import { createMock } from '@golevelup/ts-jest';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { ChunkTypeEnum, DocumentStatusEnum } from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID } from '../src/constants';
import { DatabaseService } from '../src/modules/database/services/database.service';
import { IDocumentReplacement, IStoredChunk } from '../src/modules/ingestion/interfaces/document-storage.interface';
import { DocumentRepository } from '../src/modules/ingestion/repositories/document.repository';
import { ModelRepository } from '../src/modules/providers/repositories/model.repository';
import { IVectorSearchQuery } from '../src/modules/search/interfaces/search.interface';
import { SearchRepository } from '../src/modules/search/repositories/search.repository';

const DATABASE_URL_TEST = process.env.DATABASE_URL_TEST ?? 'postgres://rag:rag@localhost:5432/rag_test';
const OTHER_WORKSPACE_ID = '00000000-0000-0000-0000-0000000000e2';

/**
 * Stored chunk with a 3-dimensional vector
 */
const chunk = (index: number, embedding: number[], overrides: Partial<IStoredChunk> = {}): IStoredChunk => ({
  index,
  content: `Chunk ${index}`,
  language: 'en',
  section: `${index + 1}. Section`,
  pageFrom: index + 1,
  pageTo: index + 1,
  type: ChunkTypeEnum.TEXT,
  tokenCount: 2,
  contentHash: `hash-${index}`,
  embedding,
  ...overrides
});

describe('SearchRepository (e2e, rag_test)', () => {
  let moduleFixture: TestingModule;
  let databaseService: DatabaseService;
  let documentRepository: DocumentRepository;
  let searchRepository: SearchRepository;
  let modelId: number;

  const store = (overrides: Partial<IDocumentReplacement>): Promise<string> =>
    documentRepository.replace({
      workspaceId: DEFAULT_WORKSPACE_ID,
      sourceFile: 'oven.md',
      title: 'Oven',
      categories: ['oven'],
      languages: ['en'],
      fileHash: 'oven-hash',
      pageCount: 2,
      modelId,
      chunks: [chunk(0, [1, 0, 0]), chunk(1, [0.8, 0.6, 0])],
      ...overrides
    });

  const query = (overrides: Partial<IVectorSearchQuery> = {}): IVectorSearchQuery => ({
    workspaceId: DEFAULT_WORKSPACE_ID,
    modelId,
    dims: 3,
    vector: [1, 0, 0],
    limit: 10,
    ...overrides
  });

  beforeAll(async () => {
    if (!new URL(DATABASE_URL_TEST).pathname.endsWith('_test')) {
      throw new Error(`Refusing to run e2e tests against ${DATABASE_URL_TEST}: they wipe tables; use a *_test database`);
    }

    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'DATABASE_URL' ? DATABASE_URL_TEST : undefined));

    moduleFixture = await Test.createTestingModule({
      providers: [
        DatabaseService,
        DocumentRepository,
        ModelRepository,
        SearchRepository,
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    databaseService = moduleFixture.get(DatabaseService);
    documentRepository = moduleFixture.get(DocumentRepository);
    searchRepository = moduleFixture.get(SearchRepository);
  });

  beforeEach(async () => {
    const { rows } = await databaseService.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'chunk_embeddings' AND indexname LIKE 'chunk_embeddings_model_%_hnsw_idx'`
    );

    for (const { indexname } of rows) {
      await databaseService.query(`DROP INDEX ${indexname}`);
    }

    await databaseService.query('TRUNCATE documents RESTART IDENTITY CASCADE');
    await databaseService.query('DELETE FROM models WHERE NOT (selectable OR is_default)');
    await databaseService.query('INSERT INTO workspaces (id) VALUES ($1) ON CONFLICT (id) DO NOTHING', [OTHER_WORKSPACE_ID]);
    modelId = await moduleFixture.get(ModelRepository).ensureEmbeddingModel('ollama', 'tiny', 3);
  });

  afterAll(async () => {
    await moduleFixture.close();
  });

  describe('findEmbeddingModelId()', () => {
    it('finds a registered model and returns null for an unknown one', async () => {
      await expect(moduleFixture.get(ModelRepository).findEmbeddingModelId('ollama', 'tiny', 3)).resolves.toBe(modelId);
      await expect(moduleFixture.get(ModelRepository).findEmbeddingModelId('ollama', 'tiny', 4)).resolves.toBeNull();
    });
  });

  describe('findCategories()', () => {
    it('lists the categories of ready documents of the workspace with their count and languages', async () => {
      await store({ languages: ['uk', 'en'] });
      await store({ sourceFile: 'oven-2.md', fileHash: 'oven-2', languages: ['de'] });
      await store({ workspaceId: OTHER_WORKSPACE_ID, sourceFile: 'secret.md', categories: ['secret'], fileHash: 'secret' });

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID)).resolves.toEqual([
        { category: 'oven', documents: 2, languages: ['de', 'en', 'uk'] }
      ]);
    });
  });

  describe('findLanguages()', () => {
    it('lists the chunk languages of ready documents with their chunk counts, the most frequent first', async () => {
      await store({ chunks: [chunk(0, [1, 0, 0], { language: 'de' }), chunk(1, [0, 1, 0], { language: 'en' }), chunk(2, [0, 0, 1])] });

      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID)).resolves.toEqual([
        { language: 'en', chunks: 2 },
        { language: 'de', chunks: 1 }
      ]);
    });

    it('counts only the workspace and, when given, the category', async () => {
      await store({ chunks: [chunk(0, [1, 0, 0], { language: 'uk' })] });
      await store({ sourceFile: 'washer.md', categories: ['washing'], fileHash: 'washer', chunks: [chunk(0, [1, 0, 0])] });
      await store({
        workspaceId: OTHER_WORKSPACE_ID,
        sourceFile: 'secret.md',
        fileHash: 'secret',
        chunks: [chunk(0, [1, 0, 0], { language: 'pl' })]
      });

      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID)).resolves.toEqual([
        { language: 'en', chunks: 1 },
        { language: 'uk', chunks: 1 }
      ]);
      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID, 'washing')).resolves.toEqual([{ language: 'en', chunks: 1 }]);
    });

    it('skips documents that are not ready', async () => {
      const documentId = await store({});

      await databaseService.query('UPDATE documents SET status = $1 WHERE id = $2', [DocumentStatusEnum.FAILED, documentId]);

      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID)).resolves.toEqual([]);
    });
  });

  describe('findNearest()', () => {
    it('returns the nearest chunks first, with similarity = 1 − cosine distance, document attributes and the vector', async () => {
      const documentId = await store({});

      const chunks = await searchRepository.findNearest(query());

      expect(chunks.map(found => found.content)).toEqual(['Chunk 0', 'Chunk 1']);
      expect(chunks[0]?.score).toBeCloseTo(1);
      expect(chunks[1]?.score).toBeCloseTo(0.8);
      expect(chunks[0]).toMatchObject({
        documentId,
        sourceFile: 'oven.md',
        title: 'Oven',
        category: 'oven',
        language: 'en',
        pageFrom: 1,
        pageTo: 1,
        section: '1. Section',
        chunkType: ChunkTypeEnum.TEXT
      });
      expect(typeof chunks[0]?.id).toBe('string');
      expect(chunks[0]?.embedding).toEqual([1, 0, 0]);
      expect(chunks[0]).not.toHaveProperty('distance');
    });

    it('respects the limit', async () => {
      await store({});

      await expect(searchRepository.findNearest(query({ limit: 1 }))).resolves.toHaveLength(1);
    });

    it('never returns chunks of another workspace, even the nearest ones', async () => {
      await store({ chunks: [chunk(0, [0, 1, 0])] });
      await store({ workspaceId: OTHER_WORKSPACE_ID, sourceFile: 'secret.md', fileHash: 'secret', chunks: [chunk(0, [1, 0, 0])] });

      const chunks = await searchRepository.findNearest(query());

      expect(chunks.map(found => found.sourceFile)).toEqual(['oven.md']);
      await expect(searchRepository.findNearest(query({ workspaceId: OTHER_WORKSPACE_ID }))).resolves.toMatchObject([
        { sourceFile: 'secret.md' }
      ]);
    });

    it('filters by category when one is given', async () => {
      await store({ chunks: [chunk(0, [0, 1, 0])] });
      await store({ sourceFile: 'washer.md', categories: ['washing'], fileHash: 'washer', chunks: [chunk(0, [1, 0, 0])] });

      const chunks = await searchRepository.findNearest(query({ category: 'oven' }));

      expect(chunks.map(found => found.category)).toEqual(['oven']);
    });

    it('skips documents that are not ready', async () => {
      const documentId = await store({});

      await databaseService.query('UPDATE documents SET status = $1 WHERE id = $2', [DocumentStatusEnum.PROCESSING, documentId]);

      await expect(searchRepository.findNearest(query())).resolves.toEqual([]);
    });

    it('searches only the vectors of the requested model', async () => {
      await store({});
      const otherModelId = await moduleFixture.get(ModelRepository).ensureEmbeddingModel('ollama', 'other', 3);

      await expect(searchRepository.findNearest(query({ modelId: otherModelId }))).resolves.toEqual([]);
    });

    it.each([
      ['a fractional model id', { modelId: 1.5 }],
      ['a zero model id', { modelId: 0 }],
      ['fractional dimensions', { dims: 2.5 }]
    ])('refuses %s before it reaches the SQL text', async (_case, overrides) => {
      await expect(searchRepository.findNearest(query(overrides))).rejects.toThrow('Invalid embedding model');
    });
  });
});
