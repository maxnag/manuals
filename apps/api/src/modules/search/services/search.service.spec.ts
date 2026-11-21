import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { ChunkTypeEnum } from '@manuals/shared';

import { SEARCH_CANDIDATES_PER_QUERY } from '../../../constants';
import { IEmbeddingProvider } from '../../providers/interfaces/embedding-provider.interface';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { ICandidateChunk } from '../interfaces/search.interface';
import { SearchRepository } from '../repositories/search.repository';
import { SearchService } from './search.service';

const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

/**
 * Candidate with the given id, language, vector and similarity
 */
const candidate = (id: string, language: string, embedding: number[], score: number): ICandidateChunk => ({
  id,
  documentId: 'doc',
  sourceFile: 'microwave.md',
  title: 'Microwave',
  categories: ['microwave'],
  appliance: null,
  content: `chunk ${id}`,
  language,
  pageFrom: null,
  pageTo: null,
  section: null,
  chunkType: ChunkTypeEnum.TEXT,
  score,
  embedding
});

describe('SearchService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: SearchService;
  let searchRepository: SearchRepository;
  let modelRepository: ModelRepository;
  let embeddingProvider: IEmbeddingProvider;
  let providers: IWorkspaceProviders;

  beforeEach(async () => {
    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => {
      if (key === 'TOP_K') {
        return 2;
      }

      return undefined;
    });

    embeddingProvider = createMock<IEmbeddingProvider>({ provider: 'ollama', model: 'qwen3-embedding:8b', dims: 2 });
    providers = createMock<IWorkspaceProviders>({ embedding: embeddingProvider, duplicateSimilarity: 0.86 });

    moduleFixture = await Test.createTestingModule({
      providers: [
        SearchService,
        { provide: SearchRepository, useValue: createMock<SearchRepository>() },
        { provide: ModelRepository, useValue: createMock<ModelRepository>() },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    service = moduleFixture.get(SearchService);
    searchRepository = moduleFixture.get(SearchRepository);
    modelRepository = moduleFixture.get(ModelRepository);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(modelRepository, 'findEmbeddingModelId').mockResolvedValue(7);
    jest.spyOn(embeddingProvider, 'embedQuery').mockImplementation(query => Promise.resolve(query.startsWith('ru') ? [1, 0] : [0, 1]));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('search()', () => {
    it('embeds every distinct query and searches each with the active model, the workspace and the category', async () => {
      const findSpy = jest.spyOn(searchRepository, 'findNearest').mockResolvedValue([]);
      const embedSpy = jest.spyOn(embeddingProvider, 'embedQuery');

      await service.search({
        workspaceId: WORKSPACE_ID,
        providers,
        queries: ['ru question', ' ru question ', 'en question'],
        categories: ['microwave']
      });

      expect(embedSpy.mock.calls.map(([query]) => query)).toEqual(['ru question', 'en question']);
      expect(findSpy).toHaveBeenCalledTimes(2);
      expect(findSpy).toHaveBeenCalledWith({
        workspaceId: WORKSPACE_ID,
        modelId: 7,
        dims: 2,
        vector: [1, 0],
        categories: ['microwave'],
        limit: SEARCH_CANDIDATES_PER_QUERY
      });
    });

    it('fuses the rankings, collapses translations, prefers the language of the question and cuts TOP_K', async () => {
      const en = candidate('en', 'en', [1, 0], 0.9);
      const ru = candidate('ru', 'ru', [0.95, 0.05], 0.85);
      const other = candidate('other', 'en', [0, 1], 0.6);
      const last = candidate('last', 'de', [-1, 0], 0.4);

      jest.spyOn(searchRepository, 'findNearest').mockResolvedValueOnce([en, ru, other, last]).mockResolvedValueOnce([ru, en, other]);

      const result = await service.search({ workspaceId: WORKSPACE_ID, providers, queries: ['ru q', 'en q'], preferredLanguage: 'ru' });

      expect(result.chunks.map(chunk => [chunk.id, chunk.duplicateIds])).toEqual([
        ['ru', ['en']],
        ['other', []]
      ]);
      expect(result).toMatchObject({ maxScore: 0.9, candidateCount: 4 });
    });

    it('lifts the chunks that contain the code of the question above a closer code table without it', async () => {
      const microwave = { ...candidate('microwave', 'de', [1, 0], 0.61), content: '| E-1 | … |\n| E-3 | Tür offen |' };
      const oven = { ...candidate('oven', 'ru', [0, 1], 0.57), content: '| E-5 | Датчик температуры |' };
      const washer = { ...candidate('washer', 'en', [-1, 0], 0.52), content: '| E-5 | Drain problem |' };

      jest.spyOn(searchRepository, 'findNearest').mockResolvedValue([microwave, oven, washer]);

      const result = await service.search({ workspaceId: WORKSPACE_ID, providers, queries: ['Показывает Е-5, что делать?'], topK: 3 });

      expect(result.chunks.map(chunk => chunk.id)).toEqual(['oven', 'washer', 'microwave']);
      expect(result.maxScore).toBeCloseTo(0.61);
    });

    it('lets the request override TOP_K', async () => {
      jest
        .spyOn(searchRepository, 'findNearest')
        .mockResolvedValue([candidate('a', 'en', [1, 0], 0.9), candidate('b', 'en', [0, 1], 0.8), candidate('c', 'en', [-1, 0], 0.7)]);

      const result = await service.search({ workspaceId: WORKSPACE_ID, providers, queries: ['q'], topK: 3 });

      expect(result.chunks).toHaveLength(3);
    });

    it('returns an empty result without embedding when no document has vectors of the active model', async () => {
      jest.spyOn(modelRepository, 'findEmbeddingModelId').mockResolvedValue(null);
      const embedSpy = jest.spyOn(embeddingProvider, 'embedQuery');
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await expect(service.search({ workspaceId: WORKSPACE_ID, providers, queries: ['q'] })).resolves.toEqual({
        chunks: [],
        maxScore: null,
        candidateCount: 0
      });
      expect(embedSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalled();
    });

    it('reports no max score when nothing is found', async () => {
      jest.spyOn(searchRepository, 'findNearest').mockResolvedValue([]);

      await expect(service.search({ workspaceId: WORKSPACE_ID, providers, queries: ['q'] })).resolves.toEqual({
        chunks: [],
        maxScore: null,
        candidateCount: 0
      });
    });

    it('rejects a request without a non-empty query', async () => {
      await expect(service.search({ workspaceId: WORKSPACE_ID, providers, queries: ['  ', ''] })).rejects.toThrow(
        'At least one non-empty query is required'
      );
    });
  });
});
