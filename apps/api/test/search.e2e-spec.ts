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
      appliance: null,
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
    categories: [],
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

    await databaseService.query('TRUNCATE documents, categories RESTART IDENTITY CASCADE');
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
    /**
     * A kitchen oven, a kitchen microwave and a bathroom boiler, all three ready
     */
    const storeKitchen = async (): Promise<void> => {
      await store({ categories: ['Kitchen', 'oven'], languages: ['en'] });
      await store({ sourceFile: 'microwave.md', fileHash: 'microwave', categories: ['kitchen', 'microwave'], languages: ['uk'] });
      await store({ sourceFile: 'boiler.md', fileHash: 'boiler', categories: ['bathroom', 'boiler'], languages: ['de'] });
    };

    it('lists the categories of the workspace alphabetically with their count and languages', async () => {
      await store({ languages: ['uk', 'en'] });
      await store({ sourceFile: 'oven-2.md', fileHash: 'oven-2', languages: ['de'] });
      await store({ workspaceId: OTHER_WORKSPACE_ID, sourceFile: 'secret.md', categories: ['secret'], fileHash: 'secret' });

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, [])).resolves.toEqual([
        { category: 'oven', documents: 2, languages: ['de', 'en', 'uk'], selected: false }
      ]);
    });

    it('lists the categories of documents in any processing state', async () => {
      const failedId = await store({ categories: ['hob'] });
      const pendingId = await store({ sourceFile: 'kettle.md', fileHash: 'kettle', categories: ['kettle'] });

      await databaseService.query('UPDATE documents SET status = $1 WHERE id = $2', [DocumentStatusEnum.FAILED, failedId]);
      await databaseService.query('UPDATE documents SET status = $1 WHERE id = $2', [DocumentStatusEnum.PENDING, pendingId]);

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, [])).resolves.toMatchObject([
        { category: 'hob', documents: 1 },
        { category: 'kettle', documents: 1 }
      ]);
    });

    it('never lists a category whose documents are all deleted', async () => {
      const documentId = await store({ categories: ['hob'] });

      await documentRepository.delete(DEFAULT_WORKSPACE_ID, documentId);

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, [])).resolves.toEqual([]);
    });

    it('lists, for a selected category, itself marked with the documents it matches, and the other categories of those documents', async () => {
      await storeKitchen();

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, ['kitchen'])).resolves.toEqual([
        { category: 'Kitchen', documents: 2, languages: ['en', 'uk'], selected: true },
        { category: 'microwave', documents: 1, languages: ['uk'], selected: false },
        { category: 'oven', documents: 1, languages: ['en'], selected: false }
      ]);
    });

    it('lists a selected category that only one document has, even with nothing else to narrow to', async () => {
      await store({ categories: ['induction_hob'], languages: ['en', 'uk'] });

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, ['INDUCTION_HOB'])).resolves.toEqual([
        { category: 'induction_hob', documents: 1, languages: ['en', 'uk'], selected: true }
      ]);
    });

    it('narrows to the documents that have every selected category, compared case-insensitively', async () => {
      await storeKitchen();
      await store({ sourceFile: 'oven-2.md', fileHash: 'oven-2', categories: ['kitchen', 'oven', 'Electrolux'] });

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, ['KITCHEN', 'Oven'])).resolves.toEqual([
        { category: 'Electrolux', documents: 1, languages: ['en'], selected: false },
        { category: 'Kitchen', documents: 2, languages: ['en'], selected: true },
        { category: 'oven', documents: 2, languages: ['en'], selected: true }
      ]);
    });

    it('counts a category selected twice in different case once', async () => {
      await storeKitchen();

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, ['oven', 'OVEN'])).resolves.toEqual([
        { category: 'Kitchen', documents: 1, languages: ['en'], selected: false },
        { category: 'oven', documents: 1, languages: ['en'], selected: true }
      ]);
    });

    it('keeps the selected categories that have documents with 0 when no document has all of them', async () => {
      await storeKitchen();

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, ['oven', 'boiler'])).resolves.toEqual([
        { category: 'boiler', documents: 0, languages: [], selected: true },
        { category: 'oven', documents: 0, languages: [], selected: true }
      ]);
    });

    it('leaves out a selected category without documents, so a client sees it is gone', async () => {
      await storeKitchen();

      const documentId = await store({ sourceFile: 'hob.md', fileHash: 'hob', categories: ['kitchen', 'hob'] });

      await documentRepository.delete(DEFAULT_WORKSPACE_ID, documentId);

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, ['kitchen', 'hob'])).resolves.toEqual([
        { category: 'Kitchen', documents: 0, languages: [], selected: true }
      ]);
      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, ['garage'])).resolves.toEqual([]);
    });

    it('never counts documents of another workspace with the same categories', async () => {
      await storeKitchen();
      await store({ workspaceId: OTHER_WORKSPACE_ID, sourceFile: 'secret.md', fileHash: 'secret', categories: ['kitchen', 'secret'] });

      await expect(searchRepository.findCategories(DEFAULT_WORKSPACE_ID, ['kitchen'])).resolves.toEqual([
        { category: 'Kitchen', documents: 2, languages: ['en', 'uk'], selected: true },
        { category: 'microwave', documents: 1, languages: ['uk'], selected: false },
        { category: 'oven', documents: 1, languages: ['en'], selected: false }
      ]);
      await expect(searchRepository.findCategories(OTHER_WORKSPACE_ID, ['kitchen'])).resolves.toEqual([
        { category: 'kitchen', documents: 1, languages: ['en'], selected: true },
        { category: 'secret', documents: 1, languages: ['en'], selected: false }
      ]);
    });
  });

  describe('findLanguages()', () => {
    it('lists the chunk languages of ready documents with their chunk counts, the most frequent first', async () => {
      await store({ chunks: [chunk(0, [1, 0, 0], { language: 'de' }), chunk(1, [0, 1, 0], { language: 'en' }), chunk(2, [0, 0, 1])] });

      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID, [])).resolves.toEqual([
        { language: 'en', chunks: 2 },
        { language: 'de', chunks: 1 }
      ]);
    });

    it('counts only the workspace and, when given, the documents that have every category', async () => {
      await store({ chunks: [chunk(0, [1, 0, 0], { language: 'uk' })] });
      await store({ sourceFile: 'washer.md', categories: ['washing'], fileHash: 'washer', chunks: [chunk(0, [1, 0, 0])] });
      await store({
        workspaceId: OTHER_WORKSPACE_ID,
        sourceFile: 'secret.md',
        fileHash: 'secret',
        chunks: [chunk(0, [1, 0, 0], { language: 'pl' })]
      });

      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID, [])).resolves.toEqual([
        { language: 'en', chunks: 1 },
        { language: 'uk', chunks: 1 }
      ]);
      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID, ['Washing'])).resolves.toEqual([{ language: 'en', chunks: 1 }]);
      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID, ['washing', 'oven'])).resolves.toEqual([]);
    });

    it('skips documents that are not ready', async () => {
      const documentId = await store({});

      await databaseService.query('UPDATE documents SET status = $1 WHERE id = $2', [DocumentStatusEnum.FAILED, documentId]);

      await expect(searchRepository.findLanguages(DEFAULT_WORKSPACE_ID, [])).resolves.toEqual([]);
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
        categories: ['oven'],
        appliance: null,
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

      const chunks = await searchRepository.findNearest(query({ categories: ['oven'] }));

      expect(chunks.map(found => found.categories)).toEqual([['oven']]);
    });

    it.each([
      ['one shared category: both documents', ['kitchen'], ['microwave.md', 'oven.md']],
      ['every category of one document: that document', ['kitchen', 'oven'], ['oven.md']],
      ['another case', ['KITCHEN', 'Oven'], ['oven.md']],
      ['a category given twice', ['oven', 'OVEN'], ['oven.md']],
      ['categories no document has together: nothing', ['oven', 'microwave'], []],
      ['an unknown category: nothing', ['garage'], []]
    ])('searches the documents that have every category, %s', async (_case, categories, expected) => {
      await store({ categories: ['kitchen', 'oven'], chunks: [chunk(0, [1, 0, 0])] });
      await store({
        sourceFile: 'microwave.md',
        fileHash: 'microwave',
        categories: ['Kitchen', 'microwave'],
        appliance: null,
        chunks: [chunk(0, [0.8, 0.6, 0])]
      });

      const chunks = await searchRepository.findNearest(query({ categories }));

      expect(chunks.map(found => found.sourceFile).sort((left, right) => left.localeCompare(right))).toEqual(expected);
    });

    it('returns the categories of the document of each chunk in their order, and its kind of product', async () => {
      await store({ categories: ['Kitchen', 'oven'], appliance: 'oven' });

      const chunks = await searchRepository.findNearest(query());

      expect(chunks.map(found => [found.categories, found.appliance])).toEqual([
        [['Kitchen', 'oven'], 'oven'],
        [['Kitchen', 'oven'], 'oven']
      ]);
    });

    it('filters by categories only within the workspace', async () => {
      await store({ categories: ['kitchen'], chunks: [chunk(0, [0, 1, 0])] });
      await store({
        workspaceId: OTHER_WORKSPACE_ID,
        sourceFile: 'secret.md',
        fileHash: 'secret',
        categories: ['kitchen'],
        appliance: null,
        chunks: [chunk(0, [1, 0, 0])]
      });

      await expect(searchRepository.findNearest(query({ categories: ['kitchen'] }))).resolves.toMatchObject([{ sourceFile: 'oven.md' }]);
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
