import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';

import { ChunkTypeEnum, GuardrailCodeEnum } from '@manuals/shared';

import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { IAnalyzedQuery } from '../interfaces/query.interface';
import { IRankedChunk } from '../interfaces/search.interface';
import { QueryAnalyzerService } from './query-analyzer.service';
import { RetrievalService } from './retrieval.service';
import { SearchService } from './search.service';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const THRESHOLD = 0.55;

const PROVIDERS = createMock<IWorkspaceProviders>({ scoreThreshold: THRESHOLD });

const OVEN: IRankedChunk = {
  id: '11',
  documentId: 'doc',
  sourceFile: 'oven.md',
  title: 'Oven',
  categories: ['oven'],
  appliance: null,
  content: '| E-5 | Датчик температуры |',
  language: 'ru',
  pageFrom: null,
  pageTo: null,
  section: '6. Коды ошибок',
  chunkType: ChunkTypeEnum.TABLE,
  score: 0.7,
  rrfScore: 0.03,
  duplicateIds: []
};

/**
 * Analysis of a Polish question about Russian manuals: one translation
 *
 * @param {string} question
 *
 * @returns {IAnalyzedQuery}
 */
const analyzedOf = (question: string): IAnalyzedQuery => ({
  question,
  language: 'pl',
  documentLanguages: ['ru'],
  translations: [{ language: 'ru', text: `ru: ${question}` }],
  queries: [question, `ru: ${question}`]
});

describe('RetrievalService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: RetrievalService;
  let queryAnalyzerService: QueryAnalyzerService;
  let searchService: SearchService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        RetrievalService,
        { provide: QueryAnalyzerService, useValue: createMock<QueryAnalyzerService>() },
        { provide: SearchService, useValue: createMock<SearchService>() }
      ]
    }).compile();

    service = moduleFixture.get(RetrievalService);
    queryAnalyzerService = moduleFixture.get(QueryAnalyzerService);
    searchService = moduleFixture.get(SearchService);

    jest.spyOn(queryAnalyzerService, 'analyze').mockImplementation(({ question }) => Promise.resolve(analyzedOf(question)));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('retrieve()', () => {
    it('searches the workspace with the question and its translations, preferring the language of the question', async () => {
      const analyzeSpy = jest.spyOn(queryAnalyzerService, 'analyze');
      const searchSpy = jest.spyOn(searchService, 'search').mockResolvedValue({ chunks: [OVEN], maxScore: 0.7, candidateCount: 4 });
      const request = { workspaceId: WORKSPACE_ID, question: 'Co oznacza E-5?', categories: ['oven'], providers: PROVIDERS };

      await expect(service.retrieve(request)).resolves.toEqual({
        analyzed: analyzedOf(request.question),
        chunks: [OVEN],
        maxScore: 0.7
      });
      expect(analyzeSpy).toHaveBeenCalledWith(request);
      expect(searchSpy).toHaveBeenCalledWith({
        workspaceId: WORKSPACE_ID,
        queries: [request.question, `ru: ${request.question}`],
        categories: ['oven'],
        preferredLanguage: 'pl',
        providers: PROVIDERS
      });
    });

    it('lets passages through at exactly the threshold', async () => {
      jest.spyOn(searchService, 'search').mockResolvedValue({ chunks: [OVEN], maxScore: THRESHOLD, candidateCount: 1 });

      const retrieval = await service.retrieve({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question: 'Датчик температуры' });

      expect(retrieval.guardrail).toBeUndefined();
    });

    it.each([
      ['below the similarity threshold', OVEN, THRESHOLD - 0.01, 'Как долететь до Луны?', GuardrailCodeEnum.LOW_SCORE],
      ['when nothing was found', undefined, null, 'Вопрос', GuardrailCodeEnum.LOW_SCORE],
      ['for a code no passage has', OVEN, 0.7, 'Духовка показывает E-7', GuardrailCodeEnum.UNKNOWN_CODE]
    ])('fires a guardrail %s and still returns the passages', async (_case, chunk, maxScore, question, guardrail) => {
      const chunks = chunk === undefined ? [] : [chunk];

      jest.spyOn(searchService, 'search').mockResolvedValue({ chunks, maxScore, candidateCount: chunks.length });

      await expect(service.retrieve({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question })).resolves.toMatchObject({
        chunks,
        maxScore,
        guardrail
      });
    });

    it('matches a code written another way (Cyrillic Е, no hyphen)', async () => {
      jest.spyOn(searchService, 'search').mockResolvedValue({ chunks: [OVEN], maxScore: 0.7, candidateCount: 1 });

      const retrieval = await service.retrieve({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question: 'Духовка показывает Е5' });

      expect(retrieval.guardrail).toBeUndefined();
    });

    it('propagates a search failure', async () => {
      jest.spyOn(searchService, 'search').mockRejectedValue(new Error('connection refused'));

      await expect(service.retrieve({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question: 'E-5' })).rejects.toThrow(
        'connection refused'
      );
    });
  });
});
