import { createMock } from '@golevelup/ts-jest';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { ChunkTypeEnum, DocumentStatusEnum } from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID } from '../src/constants';
import { DatabaseService } from '../src/modules/database/services/database.service';
import { IDocumentReplacement, IPendingDocument, IStoredChunk } from '../src/modules/ingestion/interfaces/document-storage.interface';
import { DocumentRepository } from '../src/modules/ingestion/repositories/document.repository';
import { ModelRepository } from '../src/modules/providers/repositories/model.repository';

const DATABASE_URL_TEST = process.env.DATABASE_URL_TEST ?? 'postgres://rag:rag@localhost:5432/rag_test';
const OTHER_WORKSPACE_ID = '00000000-0000-0000-0000-0000000000e2';

const chunk = (index: number, overrides: Partial<IStoredChunk> = {}): IStoredChunk => ({
  index,
  content: `Chunk ${index}`,
  language: 'en',
  section: '1. Safety',
  pageFrom: null,
  pageTo: null,
  type: ChunkTypeEnum.TEXT,
  tokenCount: 2,
  contentHash: `hash-${index}`,
  embedding: [index, 1, 0],
  ...overrides
});

describe('Ingestion repositories (e2e, rag_test)', () => {
  let moduleFixture: TestingModule;
  let databaseService: DatabaseService;
  let documentRepository: DocumentRepository;
  let modelRepository: ModelRepository;
  let modelId: number;

  const replacement = (overrides: Partial<IDocumentReplacement> = {}): IDocumentReplacement => ({
    workspaceId: DEFAULT_WORKSPACE_ID,
    sourceFile: 'oven.md',
    title: 'Oven',
    categories: ['oven'],
    appliance: null,
    languages: ['en'],
    fileHash: 'file-hash-1',
    pageCount: null,
    modelId,
    chunks: [chunk(0), chunk(1)],
    ...overrides
  });

  const categoriesOf = async (documentId: string): Promise<string[]> =>
    (
      await databaseService.query<{ name: string }>(
        `SELECT c.name FROM document_categories dc JOIN categories c ON c.id = dc.category_id WHERE dc.document_id = $1 ORDER BY c.name`,
        [documentId]
      )
    ).rows.map(row => row.name);

  const categoryNames = async (workspaceId: string): Promise<string[]> =>
    (
      await databaseService.query<{ name: string }>('SELECT name FROM categories WHERE workspace_id = $1 ORDER BY name', [workspaceId])
    ).rows.map(row => row.name);

  const documentCount = async (): Promise<number> =>
    (await databaseService.query<{ count: number }>('SELECT count(*)::int AS count FROM documents')).rows[0]?.count ?? 0;

  beforeAll(async () => {
    if (!new URL(DATABASE_URL_TEST).pathname.endsWith('_test')) {
      throw new Error(`Refusing to run e2e tests against ${DATABASE_URL_TEST}: they wipe tables; use a *_test database`);
    }

    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'DATABASE_URL' ? DATABASE_URL_TEST : undefined));

    moduleFixture = await Test.createTestingModule({
      providers: [DatabaseService, DocumentRepository, ModelRepository, { provide: ConfigService, useValue: configService }]
    }).compile();

    databaseService = moduleFixture.get(DatabaseService);
    documentRepository = moduleFixture.get(DocumentRepository);
    modelRepository = moduleFixture.get(ModelRepository);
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
    modelId = await modelRepository.ensureEmbeddingModel('ollama', 'tiny', 3);
  });

  afterAll(async () => {
    await moduleFixture.close();
  });

  describe('ModelRepository', () => {
    it('registers a model once and returns the same id for the same provider, model and dims', async () => {
      await expect(modelRepository.ensureEmbeddingModel('ollama', 'tiny', 3)).resolves.toBe(modelId);
      await expect(modelRepository.ensureEmbeddingModel('ollama', 'tiny', 4)).resolves.not.toBe(modelId);
    });

    it('creates a partial expression HNSW index for the model', async () => {
      const { rows } = await databaseService.query<{ indexdef: string }>('SELECT indexdef FROM pg_indexes WHERE indexname = $1', [
        `chunk_embeddings_model_${modelId}_hnsw_idx`
      ]);

      expect(rows[0]?.indexdef).toContain(`USING hnsw (((embedding)::vector(3)) vector_cosine_ops) WHERE (model_id = ${modelId})`);
    });

    it('rejects dimensions above the pgvector HNSW limit', async () => {
      await expect(modelRepository.ensureEmbeddingModel('ollama', 'huge', 4096)).rejects.toThrow(/models_dims_check/);
    });
  });

  describe('DocumentRepository', () => {
    it('stores a document with its chunks and embeddings', async () => {
      await documentRepository.replace(replacement());

      await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toMatchObject({
        file_hash: 'file-hash-1',
        chunk_count: 2,
        embedded_count: 2,
        content_hashes: ['hash-0', 'hash-1']
      });
      await expect(documentRepository.readEmbeddingCache(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toEqual(
        new Map([
          ['hash-0', [0, 1, 0]],
          ['hash-1', [1, 1, 0]]
        ])
      );
    });

    it('replaces the previous version of the same file instead of adding a second one', async () => {
      await documentRepository.replace(replacement());
      await documentRepository.replace(replacement({ fileHash: 'file-hash-2', chunks: [chunk(0, { contentHash: 'hash-new' })] }));

      expect(await documentCount()).toBe(1);
      await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toMatchObject({
        file_hash: 'file-hash-2',
        chunk_count: 1
      });
    });

    it('counts only the embeddings of the requested model', async () => {
      const otherModelId = await modelRepository.ensureEmbeddingModel('ollama', 'other', 3);

      await documentRepository.replace(replacement());

      await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', otherModelId)).resolves.toMatchObject({
        chunk_count: 2,
        embedded_count: 0
      });
    });

    it('keeps the embeddings of other models for the chunks whose content did not change', async () => {
      const otherModelId = await modelRepository.ensureEmbeddingModel('ollama', 'other', 3);

      await documentRepository.replace(replacement());
      await documentRepository.replace(
        replacement({ modelId: otherModelId, chunks: [chunk(0, { embedding: [7, 7, 7] }), chunk(1, { contentHash: 'hash-new' })] })
      );

      await expect(documentRepository.readEmbeddingCache(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toEqual(
        new Map([['hash-0', [0, 1, 0]]])
      );
      await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toMatchObject({
        chunk_count: 2,
        embedded_count: 1
      });
      await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', otherModelId)).resolves.toMatchObject({
        chunk_count: 2,
        embedded_count: 2
      });
    });

    it('finds another file of the workspace with the same content, but not the file itself', async () => {
      await documentRepository.replace(replacement());

      await expect(documentRepository.findDuplicate(DEFAULT_WORKSPACE_ID, 'file-hash-1', 'oven-copy.md')).resolves.toEqual({
        source_file: 'oven.md'
      });
      await expect(documentRepository.findDuplicate(DEFAULT_WORKSPACE_ID, 'file-hash-1', 'oven.md')).resolves.toBeNull();
    });

    it('never sees documents of another workspace', async () => {
      await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID }));

      await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toBeNull();
      await expect(documentRepository.findDuplicate(DEFAULT_WORKSPACE_ID, 'file-hash-1', 'oven-copy.md')).resolves.toBeNull();
      await expect(documentRepository.readEmbeddingCache(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toEqual(new Map());
    });

    describe('findFile()', () => {
      it('gives the file name and content hash of a document of the workspace', async () => {
        const documentId = await documentRepository.replace(replacement());

        await expect(documentRepository.findFile(DEFAULT_WORKSPACE_ID, documentId)).resolves.toEqual({
          source_file: 'oven.md',
          file_hash: 'file-hash-1'
        });
      });

      it('never gives the file of a document of another workspace', async () => {
        const documentId = await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID }));

        await expect(documentRepository.findFile(DEFAULT_WORKSPACE_ID, documentId)).resolves.toBeNull();
        await expect(documentRepository.findFile(OTHER_WORKSPACE_ID, documentId)).resolves.toMatchObject({ source_file: 'oven.md' });
      });

      it('gives nothing for an unknown document', async () => {
        await expect(documentRepository.findFile(DEFAULT_WORKSPACE_ID, '2c4e6a8b-0d1f-4a3c-9e5b-7d9f1b3d5f70')).resolves.toBeNull();
      });

      it('gives the hash of the current version after a new version replaces the file', async () => {
        const documentId = await documentRepository.replace(replacement());

        await documentRepository.replace(replacement({ fileHash: 'file-hash-2' }));

        await expect(documentRepository.findFile(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({ file_hash: 'file-hash-2' });
      });
    });

    it('keeps the same file in two workspaces independently', async () => {
      await documentRepository.replace(replacement());
      await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID }));
      await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID, fileHash: 'file-hash-2', chunks: [chunk(0)] }));

      expect(await documentCount()).toBe(2);
      await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toMatchObject({ chunk_count: 2 });
    });

    it('rolls the whole replacement back when any insert fails, keeping the previous version', async () => {
      await documentRepository.replace(replacement());

      await expect(
        documentRepository.replace(replacement({ fileHash: 'file-hash-2', chunks: [chunk(0, { type: 'figure' as ChunkTypeEnum })] }))
      ).rejects.toThrow(/chunks_chunk_type_check/);
      await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toMatchObject({
        file_hash: 'file-hash-1',
        chunk_count: 2
      });
    });

    describe('countUnembedded()', () => {
      it('counts nothing when every chunk of a ready document has a vector of the model', async () => {
        await documentRepository.replace(replacement());

        await expect(documentRepository.countUnembedded(DEFAULT_WORKSPACE_ID, modelId)).resolves.toBe(0);
      });

      it('counts a ready document that has no vector of another model', async () => {
        const otherModelId = await modelRepository.ensureEmbeddingModel('ollama', 'other', 3);

        await documentRepository.replace(replacement());

        await expect(documentRepository.countUnembedded(DEFAULT_WORKSPACE_ID, otherModelId)).resolves.toBe(1);
      });

      it('counts a document once when only one of its chunks lacks the vector', async () => {
        await documentRepository.replace(replacement({ chunks: [chunk(0), chunk(1), chunk(2)] }));
        await databaseService.query(
          `DELETE FROM chunk_embeddings WHERE chunk_id = (SELECT id FROM chunks WHERE content_hash = 'hash-1') AND model_id = $1`,
          [modelId]
        );
        await documentRepository.replace(replacement({ sourceFile: 'washer.md', fileHash: 'file-hash-w' }));

        await expect(documentRepository.countUnembedded(DEFAULT_WORKSPACE_ID, modelId)).resolves.toBe(1);
      });

      it('does not count a document that is not ready: it is being processed or has failed', async () => {
        const otherModelId = await modelRepository.ensureEmbeddingModel('ollama', 'other', 3);
        const documentId = await documentRepository.replace(replacement());

        await documentRepository.updateStatus(DEFAULT_WORKSPACE_ID, documentId, DocumentStatusEnum.FAILED, 'broken');

        await expect(documentRepository.countUnembedded(DEFAULT_WORKSPACE_ID, otherModelId)).resolves.toBe(0);
      });

      it('never counts documents of another workspace', async () => {
        const otherModelId = await modelRepository.ensureEmbeddingModel('ollama', 'other', 3);

        await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID }));

        await expect(documentRepository.countUnembedded(DEFAULT_WORKSPACE_ID, otherModelId)).resolves.toBe(0);
        await expect(documentRepository.countUnembedded(OTHER_WORKSPACE_ID, otherModelId)).resolves.toBe(1);
      });
    });

    describe('findWorkspaceIdsByStatus()', () => {
      it('returns each workspace with a document in the state once', async () => {
        await documentRepository.replace(replacement());
        await documentRepository.replace(replacement({ sourceFile: 'washer.md', fileHash: 'file-hash-w' }));
        await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID }));

        await expect(documentRepository.findWorkspaceIdsByStatus(DocumentStatusEnum.READY)).resolves.toEqual([
          DEFAULT_WORKSPACE_ID,
          OTHER_WORKSPACE_ID
        ]);
      });

      it('leaves out a workspace whose documents are all in another state', async () => {
        const documentId = await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID }));

        await documentRepository.replace(replacement());
        await documentRepository.updateStatus(OTHER_WORKSPACE_ID, documentId, DocumentStatusEnum.FAILED, 'broken');

        await expect(documentRepository.findWorkspaceIdsByStatus(DocumentStatusEnum.READY)).resolves.toEqual([DEFAULT_WORKSPACE_ID]);
        await expect(documentRepository.findWorkspaceIdsByStatus(DocumentStatusEnum.FAILED)).resolves.toEqual([OTHER_WORKSPACE_ID]);
      });

      it('returns nothing when no document is in the state', async () => {
        await expect(documentRepository.findWorkspaceIdsByStatus(DocumentStatusEnum.READY)).resolves.toEqual([]);
      });
    });

    describe('createPending()', () => {
      const pending = {
        workspaceId: DEFAULT_WORKSPACE_ID,
        sourceFile: 'oven.pdf',
        title: null,
        categories: ['oven'],
        appliance: null,
        fileHash: 'upload-hash-1'
      };

      it('creates a pending document of the upload', async () => {
        await expect(documentRepository.createPending(pending)).resolves.toMatchObject({
          source_file: 'oven.pdf',
          categories: ['oven'],
          appliance: null,
          status: DocumentStatusEnum.PENDING,
          chunk_count: 0
        });
      });

      it('stores nothing and leaves the document of a taken name as it was', async () => {
        const documentId = await documentRepository.replace(replacement({ sourceFile: 'oven.pdf' }));

        await expect(documentRepository.createPending({ ...pending, categories: ['hob'], fileHash: 'upload-hash-2' })).resolves.toBeNull();
        await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({
          categories: ['oven'],
          appliance: null,
          status: DocumentStatusEnum.READY,
          chunk_count: 2
        });
        await expect(documentRepository.findFile(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({ file_hash: 'file-hash-1' });
        await expect(documentCount()).resolves.toBe(1);
      });

      it('takes a name that only another workspace has', async () => {
        await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID, sourceFile: 'oven.pdf' }));

        await expect(documentRepository.createPending(pending)).resolves.toMatchObject({ source_file: 'oven.pdf' });
        await expect(documentCount()).resolves.toBe(2);
      });
    });

    describe('findSourceFilesStartingWith()', () => {
      it('gives the names of the workspace that start with the prefix, the prefix taken literally', async () => {
        for (const sourceFile of ['oven.pdf', 'oven (1).pdf', 'oven_100%.pdf', 'hob.pdf']) {
          await documentRepository.replace(replacement({ sourceFile, fileHash: sourceFile }));
        }

        await expect(documentRepository.findSourceFilesStartingWith(DEFAULT_WORKSPACE_ID, 'oven')).resolves.toEqual(
          expect.arrayContaining(['oven (1).pdf', 'oven.pdf', 'oven_100%.pdf'])
        );
        await expect(documentRepository.findSourceFilesStartingWith(DEFAULT_WORKSPACE_ID, 'oven')).resolves.toHaveLength(3);
        await expect(documentRepository.findSourceFilesStartingWith(DEFAULT_WORKSPACE_ID, 'oven_1')).resolves.toEqual(['oven_100%.pdf']);
        await expect(documentRepository.findSourceFilesStartingWith(DEFAULT_WORKSPACE_ID, 'ov%')).resolves.toEqual([]);
      });

      it('never gives the names of another workspace', async () => {
        await documentRepository.replace(replacement({ workspaceId: OTHER_WORKSPACE_ID, sourceFile: 'oven.pdf' }));

        await expect(documentRepository.findSourceFilesStartingWith(DEFAULT_WORKSPACE_ID, 'oven')).resolves.toEqual([]);
      });
    });
    describe('categories', () => {
      const pending = (sourceFile: string, categories: string[], workspaceId = DEFAULT_WORKSPACE_ID): IPendingDocument => ({
        workspaceId,
        sourceFile,
        title: null,
        categories,
        fileHash: `hash-of-${sourceFile}`
      });

      it('links a new document to every category it is given, each once, case aside', async () => {
        const document = await documentRepository.createPending(pending('oven.pdf', ['Kitchen', 'oven', 'kitchen']));

        await expect(categoriesOf(document?.id as string)).resolves.toEqual(['Kitchen', 'oven']);
        await expect(categoryNames(DEFAULT_WORKSPACE_ID)).resolves.toEqual(['Kitchen', 'oven']);
        expect(document?.categories).toEqual(['Kitchen', 'oven']);
      });

      it('stores a category the workspace has under the spelling it used first', async () => {
        await documentRepository.replace(replacement({ categories: ['TV'] }));

        const document = await documentRepository.createPending(pending('remote.pdf', ['tv']));

        expect(document?.categories).toEqual(['TV']);
        await expect(categoriesOf(document?.id as string)).resolves.toEqual(['TV']);
        await expect(categoryNames(DEFAULT_WORKSPACE_ID)).resolves.toEqual(['TV']);
      });

      it('creates one category when two uploads bring it at once in different case', async () => {
        const documents = await Promise.all([
          documentRepository.createPending(pending('first.pdf', ['Tv'])),
          documentRepository.createPending(pending('second.pdf', ['tV']))
        ]);

        await expect(categoryNames(DEFAULT_WORKSPACE_ID)).resolves.toHaveLength(1);
        expect(documents[0]?.categories).toEqual(documents[1]?.categories);
      });

      it('links nothing for an upload whose name is taken, and lists its new category nowhere', async () => {
        const documentId = await documentRepository.replace(replacement({ sourceFile: 'oven.pdf' }));

        await expect(documentRepository.createPending(pending('oven.pdf', ['hob']))).resolves.toBeNull();
        await expect(categoriesOf(documentId)).resolves.toEqual(['oven']);
        await expect(
          databaseService.query('SELECT 1 FROM document_categories dc JOIN categories c ON c.id = dc.category_id WHERE c.name = $1', [
            'hob'
          ])
        ).resolves.toMatchObject({ rowCount: 0 });
      });

      it('makes the categories of a new version the only ones of the document', async () => {
        const documentId = await documentRepository.replace(replacement({ categories: ['oven', 'kitchen'] }));

        await documentRepository.replace(replacement({ categories: ['Hob'], fileHash: 'file-hash-2' }));

        await expect(categoriesOf(documentId)).resolves.toEqual(['Hob']);
        await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({ categories: ['Hob'] });
      });

      it('keeps the categories of a document in the order given, the main one first', async () => {
        const documentId = await documentRepository.replace(replacement({ categories: ['oven', 'Kitchen', 'Electrolux'] }));

        await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({
          categories: ['oven', 'Kitchen', 'Electrolux']
        });

        await documentRepository.replace(replacement({ categories: ['Electrolux', 'oven'], fileHash: 'file-hash-2' }));

        await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({
          categories: ['Electrolux', 'oven']
        });
      });

      it('replaces the categories of a document without touching its chunks or vectors', async () => {
        const documentId = await documentRepository.replace(replacement({ categories: ['oven'] }));

        await documentRepository.replaceCategories(DEFAULT_WORKSPACE_ID, documentId, ['Kitchen', 'OVEN']);

        await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({
          categories: ['Kitchen', 'oven'],
          chunk_count: 2
        });
        await expect(documentRepository.countUnembedded(DEFAULT_WORKSPACE_ID, modelId)).resolves.toBe(0);
      });

      describe('updateCategories', () => {
        /**
         * Whether the promise settles within the time: a statement waiting for a row lock does not
         *
         * @param {Promise<unknown>} promise
         * @param {number} ms
         *
         * @returns {Promise<boolean>}
         */
        const settlesWithin = async (promise: Promise<unknown>, ms: number): Promise<boolean> =>
          Promise.race([promise.then(() => true), new Promise<boolean>(resolve => setTimeout(() => resolve(false), ms))]);

        /**
         * updated_at of a document
         *
         * @param {string} documentId
         *
         * @returns {Promise<Date>}
         */
        const updatedAtOf = async (documentId: string): Promise<Date> =>
          (await databaseService.query<{ updated_at: Date }>('SELECT updated_at FROM documents WHERE id = $1', [documentId])).rows[0]
            ?.updated_at as Date;

        it('makes the categories, in their order and stored spelling, the only ones of the document, keeps its chunks and vectors and marks it updated', async () => {
          await documentRepository.replace(replacement({ sourceFile: 'hob.md', categories: ['Kitchen'], fileHash: 'other-hash' }));
          const documentId = await documentRepository.replace(replacement({ categories: ['oven'] }));
          const updatedAt = await updatedAtOf(documentId);

          await expect(documentRepository.updateCategories(DEFAULT_WORKSPACE_ID, documentId, ['kitchen', 'Bosch', 'OVEN'])).resolves.toBe(
            DocumentStatusEnum.READY
          );
          await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({
            categories: ['Kitchen', 'Bosch', 'oven'],
            chunk_count: 2
          });
          await expect(documentRepository.countUnembedded(DEFAULT_WORKSPACE_ID, modelId)).resolves.toBe(0);
          await expect(categoryNames(DEFAULT_WORKSPACE_ID)).resolves.toEqual(['Bosch', 'Kitchen', 'oven']);
          expect((await updatedAtOf(documentId)).getTime()).toBeGreaterThan(updatedAt.getTime());
        });

        it('changes nothing for a document being processed and gives its status', async () => {
          const documentId = await documentRepository.replace(replacement({ categories: ['oven'] }));

          await documentRepository.updateStatus(DEFAULT_WORKSPACE_ID, documentId, DocumentStatusEnum.PROCESSING);

          await expect(documentRepository.updateCategories(DEFAULT_WORKSPACE_ID, documentId, ['hob'])).resolves.toBe(
            DocumentStatusEnum.PROCESSING
          );
          await expect(categoriesOf(documentId)).resolves.toEqual(['oven']);
          await expect(categoryNames(DEFAULT_WORKSPACE_ID)).resolves.toEqual(['oven']);
        });

        it('gives null for a document of another workspace and changes nothing in either', async () => {
          const documentId = await documentRepository.replace(replacement({ categories: ['oven'] }));

          await expect(documentRepository.updateCategories(OTHER_WORKSPACE_ID, documentId, ['secret'])).resolves.toBeNull();
          await expect(categoriesOf(documentId)).resolves.toEqual(['oven']);
          await expect(categoryNames(OTHER_WORKSPACE_ID)).resolves.toEqual([]);
        });

        it('waits for a worker that is marking the document processing, then refuses instead of being overwritten', async () => {
          const documentId = await documentRepository.replace(replacement({ categories: ['oven'] }));
          const worker = await databaseService.pool.connect();

          try {
            await worker.query('BEGIN');
            await worker.query('UPDATE documents SET status = $2 WHERE id = $1', [documentId, DocumentStatusEnum.PROCESSING]);

            const change = documentRepository.updateCategories(DEFAULT_WORKSPACE_ID, documentId, ['hob']);

            await expect(settlesWithin(change, 300)).resolves.toBe(false);

            await worker.query('COMMIT');

            await expect(change).resolves.toBe(DocumentStatusEnum.PROCESSING);
            await expect(categoriesOf(documentId)).resolves.toEqual(['oven']);
          } finally {
            worker.release();
          }
        });

        it('makes the worker wait until the change is stored, so the worker reads the new categories', async () => {
          const documentId = await documentRepository.replace(replacement({ categories: ['oven'] }));
          const change = await databaseService.pool.connect();

          try {
            await change.query('BEGIN');
            await change.query('SELECT status FROM documents WHERE id = $1 FOR UPDATE', [documentId]);
            await change.query('DELETE FROM document_categories WHERE document_id = $1', [documentId]);

            const marking = documentRepository.updateStatus(DEFAULT_WORKSPACE_ID, documentId, DocumentStatusEnum.PROCESSING);

            await expect(settlesWithin(marking, 300)).resolves.toBe(false);

            await change.query('COMMIT');
            await marking;
          } finally {
            change.release();
          }

          await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({
            status: DocumentStatusEnum.PROCESSING,
            categories: []
          });
        });
      });

      it('stores the kind of product of a version and gives it back with the document and its state', async () => {
        const documentId = await documentRepository.replace(replacement({ appliance: 'oven' }));

        await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({ appliance: 'oven' });
        await expect(documentRepository.findState(DEFAULT_WORKSPACE_ID, 'oven.md', modelId)).resolves.toMatchObject({ appliance: 'oven' });

        await documentRepository.replace(replacement({ appliance: null, fileHash: 'file-hash-2' }));

        await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({ appliance: null });

        await documentRepository.updateAppliance(DEFAULT_WORKSPACE_ID, documentId, 'stove');
        await documentRepository.updateAppliance(OTHER_WORKSPACE_ID, documentId, 'secret');

        await expect(documentRepository.findById(DEFAULT_WORKSPACE_ID, documentId)).resolves.toMatchObject({
          appliance: 'stove',
          chunk_count: 2
        });
      });

      it('refuses an empty kind of product', async () => {
        await expect(documentRepository.replace(replacement({ appliance: '' }))).rejects.toThrow(/documents_appliance_check/);
      });

      it('drops the links of a deleted document and keeps the category', async () => {
        const documentId = await documentRepository.replace(replacement());

        await documentRepository.delete(DEFAULT_WORKSPACE_ID, documentId);

        await expect(databaseService.query('SELECT 1 FROM document_categories')).resolves.toMatchObject({ rowCount: 0 });
        await expect(categoryNames(DEFAULT_WORKSPACE_ID)).resolves.toEqual(['oven']);
      });

      it('keeps the categories of each workspace apart, each with its own spelling', async () => {
        await documentRepository.replace(replacement({ categories: ['TV'] }));
        await documentRepository.createPending(pending('remote.pdf', ['tv'], OTHER_WORKSPACE_ID));

        await expect(categoryNames(DEFAULT_WORKSPACE_ID)).resolves.toEqual(['TV']);
        await expect(categoryNames(OTHER_WORKSPACE_ID)).resolves.toEqual(['tv']);
      });

      it('refuses to link a document to a category of another workspace', async () => {
        const documentId = await documentRepository.replace(replacement());
        const { rows } = await databaseService.query<{ id: string }>(
          `INSERT INTO categories (workspace_id, name) VALUES ($1, 'secret') RETURNING id`,
          [OTHER_WORKSPACE_ID]
        );

        await expect(
          databaseService.query(
            'INSERT INTO document_categories (document_id, category_id, workspace_id, position) VALUES ($1, $2, $3, 1)',
            [documentId, rows[0]?.id, DEFAULT_WORKSPACE_ID]
          )
        ).rejects.toThrow(/document_categories_category_id_workspace_id_fkey/);
        await expect(
          databaseService.query(
            'INSERT INTO document_categories (document_id, category_id, workspace_id, position) VALUES ($1, $2, $3, 1)',
            [documentId, rows[0]?.id, OTHER_WORKSPACE_ID]
          )
        ).rejects.toThrow(/document_categories_document_id_workspace_id_fkey/);
      });

      it('refuses an empty category name', async () => {
        await expect(documentRepository.createPending(pending('oven.pdf', ['']))).rejects.toThrow(/categories_name_check/);
      });
    });
  });
});
