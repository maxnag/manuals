import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import type { PoolClient, QueryResult } from 'pg';

import { ChunkTypeEnum, DocumentStatusEnum } from '@manuals/shared';

import { DatabaseService } from '../../database/services/database.service';
import { IDocumentReplacement, IStoredChunk } from '../interfaces/document-storage.interface';
import { DocumentRepository } from './document.repository';

/**
 * Spy of a query: the text and the parameters of each call, typed, for pg overloads query()
 */
type QuerySpyType = jest.SpyInstance<Promise<QueryResult>, [string, unknown[]?]>;

const WORKSPACE_ID = 'workspace-1';
const DOCUMENT_ID = 'document-1';
const CREATED_AT = new Date('2026-11-19T10:00:00.000Z');
const UPDATED_AT = new Date('2026-11-19T10:05:00.000Z');

/**
 * Query result with the given rows
 */
const result = (rows: unknown[], rowCount = rows.length): QueryResult => ({ rows, rowCount }) as unknown as QueryResult;

/**
 * Document row as Postgres returns it: timestamps as dates
 */
const documentRow = {
  id: DOCUMENT_ID,
  source_file: 'oven.pdf',
  title: 'Fictio KO60',
  category: 'oven',
  languages: ['en'],
  status: DocumentStatusEnum.READY,
  error: null,
  page_count: 12,
  chunk_count: 30,
  created_at: CREATED_AT,
  updated_at: UPDATED_AT
};

/**
 * Document as the API returns it: timestamps as ISO strings
 */
const document = { ...documentRow, created_at: CREATED_AT.toISOString(), updated_at: UPDATED_AT.toISOString() };

/**
 * Chunk to store
 */
const storedChunk = (index: number): IStoredChunk => ({
  index,
  content: `Chunk ${index}`,
  language: 'en',
  section: '1. Safety',
  pageFrom: index + 1,
  pageTo: index + 1,
  type: ChunkTypeEnum.TEXT,
  tokenCount: 2,
  contentHash: `hash-${index}`,
  embedding: [index, 1, 0]
});

describe('DocumentRepository (unit)', () => {
  let moduleFixture: TestingModule;
  let repository: DocumentRepository;
  let databaseService: DatabaseService;
  let querySpy: QuerySpyType;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [DocumentRepository, { provide: DatabaseService, useValue: createMock<DatabaseService>() }]
    }).compile();

    repository = moduleFixture.get(DocumentRepository);
    databaseService = moduleFixture.get(DatabaseService);
    querySpy = (jest.spyOn(databaseService, 'query') as unknown as QuerySpyType).mockResolvedValue(result([]));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });

  describe('reads of one workspace', () => {
    it('reads the state of a file of the workspace for the model', async () => {
      const state = {
        id: DOCUMENT_ID,
        file_hash: 'h',
        status: DocumentStatusEnum.READY,
        chunk_count: 2,
        embedded_count: 2,
        content_hashes: []
      };

      querySpy.mockResolvedValue(result([state]));

      await expect(repository.findState(WORKSPACE_ID, 'oven.pdf', 3)).resolves.toBe(state);
      expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('d.workspace_id = $1 AND d.source_file = $2'), [
        WORKSPACE_ID,
        'oven.pdf',
        3
      ]);
    });

    it('has no state for a file the workspace does not have', async () => {
      await expect(repository.findState(WORKSPACE_ID, 'oven.pdf', 3)).resolves.toBeNull();
    });

    it('counts the ready documents of the workspace missing a vector of the model', async () => {
      querySpy.mockResolvedValue(result([{ count: 4 }]));

      await expect(repository.countUnembedded(WORKSPACE_ID, 3)).resolves.toBe(4);
      expect(querySpy).toHaveBeenCalledWith(expect.any(String), [WORKSPACE_ID, DocumentStatusEnum.READY, 3]);
    });

    it('counts nothing when the query returns no row', async () => {
      await expect(repository.countUnembedded(WORKSPACE_ID, 3)).resolves.toBe(0);
    });

    it('finds another file of the workspace with the same content', async () => {
      querySpy.mockResolvedValue(result([{ source_file: 'copy.pdf' }]));

      await expect(repository.findDuplicate(WORKSPACE_ID, 'h', 'oven.pdf')).resolves.toEqual({ source_file: 'copy.pdf' });
      expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('source_file <> $3'), [WORKSPACE_ID, 'h', 'oven.pdf']);
    });

    it('finds no duplicate when there is none', async () => {
      await expect(repository.findDuplicate(WORKSPACE_ID, 'h', 'oven.pdf')).resolves.toBeNull();
    });

    it('reads the stored vectors of a file by content hash', async () => {
      querySpy.mockResolvedValue(result([{ content_hash: 'hash-0', embedding: [1, 0, 0] }]));

      await expect(repository.readEmbeddingCache(WORKSPACE_ID, 'oven.pdf', 3)).resolves.toEqual(new Map([['hash-0', [1, 0, 0]]]));
      expect(querySpy).toHaveBeenCalledWith(expect.any(String), [WORKSPACE_ID, 'oven.pdf', 3]);
    });

    it.each([
      ['findById', () => repository.findById(WORKSPACE_ID, DOCUMENT_ID), [WORKSPACE_ID, DOCUMENT_ID]],
      ['findByHash', () => repository.findByHash(WORKSPACE_ID, 'h'), [WORKSPACE_ID, 'h']]
    ])('%s gives the document of the workspace with ISO timestamps', async (_method, call, params) => {
      querySpy.mockResolvedValue(result([documentRow]));

      await expect(call()).resolves.toEqual(document);
      expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('WHERE workspace_id = $1'), params);
    });

    it.each([
      ['findById', () => repository.findById(WORKSPACE_ID, DOCUMENT_ID)],
      ['findByHash', () => repository.findByHash(WORKSPACE_ID, 'h')],
      ['findFile', () => repository.findFile(WORKSPACE_ID, DOCUMENT_ID)]
    ])('%s gives nothing for a document the workspace does not have', async (_method, call) => {
      await expect(call()).resolves.toBeNull();
    });

    it('gives the file name and content hash of a document of the workspace', async () => {
      querySpy.mockResolvedValue(result([{ source_file: 'oven.pdf', file_hash: 'h' }]));

      await expect(repository.findFile(WORKSPACE_ID, DOCUMENT_ID)).resolves.toEqual({ source_file: 'oven.pdf', file_hash: 'h' });
      expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('WHERE workspace_id = $1 AND id = $2'), [WORKSPACE_ID, DOCUMENT_ID]);
    });

    it('lists the documents of the workspace, the newest first', async () => {
      querySpy.mockResolvedValue(result([documentRow, documentRow]));

      await expect(repository.findAll(WORKSPACE_ID)).resolves.toEqual([document, document]);
      expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('ORDER BY created_at DESC'), [WORKSPACE_ID]);
    });
  });

  it('lists each workspace with a document in the state once', async () => {
    querySpy.mockResolvedValue(result([{ workspace_id: 'a' }, { workspace_id: 'b' }]));

    await expect(repository.findWorkspaceIdsByStatus(DocumentStatusEnum.PENDING)).resolves.toEqual(['a', 'b']);
    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('DISTINCT workspace_id'), [DocumentStatusEnum.PENDING]);
  });

  it('stores the kind of product of a document of the workspace', async () => {
    await repository.updateAppliance(WORKSPACE_ID, DOCUMENT_ID, 'oven');

    expect(querySpy).toHaveBeenCalledWith('UPDATE documents SET appliance = $3 WHERE workspace_id = $1 AND id = $2', [
      WORKSPACE_ID,
      DOCUMENT_ID,
      'oven'
    ]);
  });

  it('lists the file names of the workspace that start with the prefix', async () => {
    querySpy.mockResolvedValue(result([{ source_file: 'oven.pdf' }, { source_file: 'oven (1).pdf' }]));

    await expect(repository.findSourceFilesStartingWith(WORKSPACE_ID, 'oven')).resolves.toEqual(['oven.pdf', 'oven (1).pdf']);
    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('workspace_id = $1 AND starts_with(source_file, $2)'), [
      WORKSPACE_ID,
      'oven'
    ]);
  });

  it.each([
    [1, true],
    [0, false]
  ])('deletes a document of the workspace; %s rows deleted → %s', async (rowCount, expected) => {
    querySpy.mockResolvedValue(result([], rowCount));

    await expect(repository.delete(WORKSPACE_ID, DOCUMENT_ID)).resolves.toBe(expected);
    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('WHERE workspace_id = $1 AND id = $2'), [WORKSPACE_ID, DOCUMENT_ID]);
  });

  it.each([
    ['without an error', undefined, null],
    ['with the reason of a failure', 'Not a PDF', 'Not a PDF']
  ])('updates the status of a document of the workspace %s', async (_case, error, expected) => {
    await repository.updateStatus(WORKSPACE_ID, DOCUMENT_ID, DocumentStatusEnum.FAILED, error);

    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('WHERE workspace_id = $1 AND id = $2'), [
      WORKSPACE_ID,
      DOCUMENT_ID,
      DocumentStatusEnum.FAILED,
      expected
    ]);
  });

  describe('in a transaction', () => {
    let client: PoolClient;
    let clientQuerySpy: QuerySpyType;
    let documentRows: unknown[];

    /**
     * The first call whose SQL contains the fragment
     */
    const callOf = (fragment: string): [string, unknown[]?] | undefined =>
      clientQuerySpy.mock.calls.find(([sql]) => sql.includes(fragment));

    beforeEach(() => {
      client = createMock<PoolClient>();
      documentRows = [{ id: DOCUMENT_ID }];
      clientQuerySpy = (jest.spyOn(client, 'query') as unknown as QuerySpyType).mockImplementation((sql: string) => {
        if (sql.includes('e.model_id <> $3')) {
          return Promise.resolve(result([{ content_hash: 'hash-0', model_id: 9, embedding: '[0,0,1]' }]));
        }

        if (sql.includes('FROM categories c')) {
          return Promise.resolve(
            result([
              { id: '7', name: 'TV' },
              { id: '8', name: 'kitchen' }
            ])
          );
        }

        if (sql.includes('INSERT INTO documents')) {
          return Promise.resolve(result(documentRows));
        }

        if (sql.includes('INSERT INTO chunks')) {
          return Promise.resolve(
            result([
              { id: '11', chunk_index: 1 },
              { id: '10', chunk_index: 0 }
            ])
          );
        }

        return Promise.resolve(result([]));
      });
      jest.spyOn(databaseService, 'transaction').mockImplementation(work => work(client));
    });

    describe('createPending', () => {
      const pending = { workspaceId: WORKSPACE_ID, sourceFile: 'oven.pdf', title: null, categories: ['tv', 'kitchen'], fileHash: 'h' };

      beforeEach(() => {
        documentRows = [{ ...documentRow, status: DocumentStatusEnum.PENDING }];
      });

      it('creates a pending document with the categories just linked, as the workspace spells them, never touching one of the same name', async () => {
        await expect(repository.createPending(pending)).resolves.toEqual({
          ...document,
          status: DocumentStatusEnum.PENDING,
          categories: ['TV', 'kitchen']
        });
        expect(callOf('INSERT INTO documents')).toEqual([
          expect.stringContaining('ON CONFLICT (workspace_id, source_file) DO NOTHING'),
          [WORKSPACE_ID, 'oven.pdf', null, 'TV', 'h', DocumentStatusEnum.PENDING]
        ]);
      });

      it('creates the missing categories of the workspace and links the document to all of them', async () => {
        await repository.createPending(pending);

        expect(callOf('INSERT INTO categories')).toEqual([
          expect.stringContaining('ON CONFLICT (workspace_id, lower(name)) DO NOTHING'),
          [WORKSPACE_ID, ['tv', 'kitchen']]
        ]);
        expect(callOf('FROM categories c')).toEqual([
          expect.stringContaining('lower(t.name) = lower(c.name)'),
          [WORKSPACE_ID, ['tv', 'kitchen']]
        ]);
        expect(callOf('DELETE FROM document_categories')?.[1]).toEqual([WORKSPACE_ID, DOCUMENT_ID]);
        expect(callOf('INSERT INTO document_categories')?.[1]).toEqual([WORKSPACE_ID, DOCUMENT_ID, ['7', '8']]);
      });

      it('gives null and links nothing when the workspace already has a document of the name', async () => {
        documentRows = [];

        await expect(repository.createPending(pending)).resolves.toBeNull();
        expect(callOf('INSERT INTO document_categories')).toBeUndefined();
        expect(callOf('DELETE FROM document_categories')).toBeUndefined();
      });
    });

    describe('replaceCategories', () => {
      it('makes the categories, in their order, the only ones of the document and keeps the first in the old column', async () => {
        await repository.replaceCategories(WORKSPACE_ID, DOCUMENT_ID, ['tv', 'kitchen']);

        expect(callOf('INSERT INTO categories')?.[1]).toEqual([WORKSPACE_ID, ['tv', 'kitchen']]);
        expect(callOf('UPDATE documents SET category')).toEqual([
          'UPDATE documents SET category = $3, updated_at = now() WHERE workspace_id = $1 AND id = $2',
          [WORKSPACE_ID, DOCUMENT_ID, 'TV']
        ]);
        expect(callOf('DELETE FROM document_categories')?.[1]).toEqual([WORKSPACE_ID, DOCUMENT_ID]);
        expect(callOf('INSERT INTO document_categories')?.[1]).toEqual([WORKSPACE_ID, DOCUMENT_ID, ['7', '8']]);
        expect(callOf('chunks')).toBeUndefined();
      });
    });

    describe('updateCategories', () => {
      /**
       * Makes the locked row of the document have the status, or makes the document missing
       *
       * @param {DocumentStatusEnum | null} status
       *
       * @returns {void}
       */
      const lockedStatus = (status: DocumentStatusEnum | null): void => {
        const answer = clientQuerySpy.getMockImplementation();
        const rows = status === null ? [] : [{ status }];

        clientQuerySpy.mockImplementation((sql: string, values?: unknown[]) =>
          sql.includes('FOR UPDATE') ? Promise.resolve(result(rows)) : (answer?.(sql, values) as never)
        );
      };

      it('locks the row of the document of the workspace first, then makes the categories, in their order, its only ones', async () => {
        lockedStatus(DocumentStatusEnum.READY);

        await expect(repository.updateCategories(WORKSPACE_ID, DOCUMENT_ID, ['tv', 'kitchen'])).resolves.toBe(DocumentStatusEnum.READY);
        expect(clientQuerySpy.mock.calls[0]).toEqual([
          'SELECT status FROM documents WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [WORKSPACE_ID, DOCUMENT_ID]
        ]);
        expect(callOf('UPDATE documents SET category')?.[1]).toEqual([WORKSPACE_ID, DOCUMENT_ID, 'TV']);
        expect(callOf('INSERT INTO document_categories')?.[1]).toEqual([WORKSPACE_ID, DOCUMENT_ID, ['7', '8']]);
        expect(callOf('chunks')).toBeUndefined();
      });

      it.each([DocumentStatusEnum.PENDING, DocumentStatusEnum.FAILED])('changes the categories of a %s document', async status => {
        lockedStatus(status);

        await expect(repository.updateCategories(WORKSPACE_ID, DOCUMENT_ID, ['tv'])).resolves.toBe(status);
        expect(callOf('INSERT INTO document_categories')).toBeDefined();
      });

      it('changes nothing for a document being processed and says so', async () => {
        lockedStatus(DocumentStatusEnum.PROCESSING);

        await expect(repository.updateCategories(WORKSPACE_ID, DOCUMENT_ID, ['tv'])).resolves.toBe(DocumentStatusEnum.PROCESSING);
        expect(clientQuerySpy).toHaveBeenCalledTimes(1);
      });

      it('gives null and changes nothing when the workspace has no such document', async () => {
        lockedStatus(null);

        await expect(repository.updateCategories(WORKSPACE_ID, DOCUMENT_ID, ['tv'])).resolves.toBeNull();
        expect(clientQuerySpy).toHaveBeenCalledTimes(1);
      });
    });

    describe('replace', () => {
      const replacement: IDocumentReplacement = {
        workspaceId: WORKSPACE_ID,
        sourceFile: 'oven.pdf',
        title: 'Fictio KO60',
        categories: ['tv', 'kitchen'],
        appliance: 'oven',
        languages: ['en', 'uk'],
        fileHash: 'h',
        pageCount: 12,
        modelId: 3,
        chunks: [storedChunk(0), storedChunk(1)]
      };

      it('stores the new version in one transaction and returns the id of the document', async () => {
        await expect(repository.replace(replacement)).resolves.toBe(DOCUMENT_ID);
        expect(clientQuerySpy).toHaveBeenCalledTimes(10);
      });

      it('first keeps the vectors of the other models of the same file of the workspace', async () => {
        await repository.replace(replacement);

        expect(clientQuerySpy.mock.calls[0]).toEqual([expect.stringContaining('e.model_id <> $3'), [WORKSPACE_ID, 'oven.pdf', 3]]);
      });

      it('upserts the document as ready with its languages and kind of product, its first category as the workspace spells it, and clears an old error', async () => {
        await repository.replace(replacement);

        expect(String(callOf('INSERT INTO documents')?.[0])).toContain('error = NULL');
        expect(callOf('INSERT INTO documents')?.[1]).toEqual([
          WORKSPACE_ID,
          'oven.pdf',
          'Fictio KO60',
          'TV',
          ['en', 'uk'],
          'h',
          12,
          DocumentStatusEnum.READY,
          'oven'
        ]);
      });

      it('makes the given categories the only ones of the document', async () => {
        await repository.replace(replacement);

        expect(callOf('INSERT INTO categories')?.[1]).toEqual([WORKSPACE_ID, ['tv', 'kitchen']]);
        expect(callOf('DELETE FROM document_categories')).toEqual([
          'DELETE FROM document_categories WHERE workspace_id = $1 AND document_id = $2',
          [WORKSPACE_ID, DOCUMENT_ID]
        ]);
        expect(callOf('INSERT INTO document_categories')?.[1]).toEqual([WORKSPACE_ID, DOCUMENT_ID, ['7', '8']]);
      });

      it('replaces the chunks: deletes the old ones, inserts the new ones column by column', async () => {
        await repository.replace(replacement);

        expect(callOf('DELETE FROM chunks')).toEqual(['DELETE FROM chunks WHERE document_id = $1', [DOCUMENT_ID]]);
        expect(callOf('INSERT INTO chunks')?.[1]).toEqual([
          DOCUMENT_ID,
          [0, 1],
          ['Chunk 0', 'Chunk 1'],
          ['en', 'en'],
          [1, 2],
          [1, 2],
          ['1. Safety', '1. Safety'],
          [ChunkTypeEnum.TEXT, ChunkTypeEnum.TEXT],
          [2, 2],
          ['hash-0', 'hash-1']
        ]);
      });

      it('stores the vector of each chunk under the id the database gave it, whatever the order of the returned rows', async () => {
        await repository.replace(replacement);

        expect(callOf('FROM unnest($1::bigint[], $3::text[])')?.[1]).toEqual([['10', '11'], 3, ['[0,1,0]', '[1,1,0]']]);
      });

      it('puts the kept vectors of other models back on the chunks whose content did not change', async () => {
        await repository.replace(replacement);

        expect(callOf('c.content_hash = k.content_hash')?.[1]).toEqual([DOCUMENT_ID, ['hash-0'], [9], ['[0,0,1]']]);
      });

      it('lets a failed insert through, for the transaction to keep the previous version', async () => {
        clientQuerySpy.mockReset().mockResolvedValueOnce(result([])).mockRejectedValueOnce(new Error('check constraint'));

        await expect(repository.replace(replacement)).rejects.toThrow('check constraint');
      });
    });
  });
});
