import { Injectable } from '@nestjs/common';
import { PoolClient } from 'pg';
import { toSql } from 'pgvector/pg';

import { DocumentStatusEnum, IDocument } from '@manuals/shared';

import { DatabaseService } from '../../database/services/database.service';
import {
  IDocumentFile,
  IDocumentReplacement,
  IDocumentState,
  IDuplicateDocument,
  IPendingDocument,
  IStoredChunk
} from '../interfaces/document-storage.interface';

/**
 * Columns of a document as the API returns it
 */
const DOCUMENT_COLUMNS = `id, source_file, title, appliance,
  (SELECT coalesce(array_agg(k.name ORDER BY dc.position), '{}')
   FROM document_categories dc JOIN categories k ON k.id = dc.category_id
   WHERE dc.document_id = documents.id) AS categories,
  languages, status, error, page_count,
  (SELECT count(*)::int FROM chunks c WHERE c.document_id = documents.id) AS chunk_count, created_at, updated_at`;

/**
 * A documents row with the timestamps pg returns as dates
 */
interface IDocumentRow extends Omit<IDocument, 'created_at' | 'updated_at'> {
  /**
   * When the document was uploaded or first ingested
   *
   * @var {Date}
   */
  readonly created_at: Date;

  /**
   * Last change of the document or its status
   *
   * @var {Date}
   */
  readonly updated_at: Date;
}

/**
 * A category of the workspace as the workspace stores it
 */
interface IStoredCategory {
  /**
   * Category id
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * Name in the spelling the workspace used first
   *
   * @var {string}
   */
  readonly name: string;
}

/**
 * Document of the API from its row
 *
 * @param {IDocumentRow} row
 *
 * @returns {IDocument}
 */
const toDocument = (row: IDocumentRow): IDocument => ({
  ...row,
  created_at: row.created_at.toISOString(),
  updated_at: row.updated_at.toISOString()
});

/**
 * Document repository: documents with their chunks and embeddings, always scoped to a workspace
 */
@Injectable()
export class DocumentRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Stored state of a document in any processing state: its file hash, chunk hashes and how many chunks the model
   * has embedded
   *
   * @param {string} workspaceId
   * @param {string} sourceFile
   * @param {number} modelId
   *
   * @returns {Promise<IDocumentState | null>}
   */
  async findState(workspaceId: string, sourceFile: string, modelId: number): Promise<IDocumentState | null> {
    const { rows } = await this.databaseService.query<IDocumentState>(
      `SELECT d.id, d.file_hash, d.status, d.appliance, count(c.id)::int AS chunk_count, count(e.chunk_id)::int AS embedded_count,
              coalesce(array_agg(c.content_hash ORDER BY c.chunk_index) FILTER (WHERE c.id IS NOT NULL), '{}') AS content_hashes
       FROM documents d
       LEFT JOIN chunks c ON c.document_id = d.id
       LEFT JOIN chunk_embeddings e ON e.chunk_id = c.id AND e.model_id = $3
       WHERE d.workspace_id = $1 AND d.source_file = $2
       GROUP BY d.id`,
      [workspaceId, sourceFile, modelId]
    );

    return rows[0] ?? null;
  }

  /**
   * Workspaces that have a document in the given state. A maintenance query over all workspaces: it returns ids only,
   * no document of any workspace
   *
   * @param {DocumentStatusEnum} status
   *
   * @returns {Promise<string[]>}
   */
  async findWorkspaceIdsByStatus(status: DocumentStatusEnum): Promise<string[]> {
    const { rows } = await this.databaseService.query<{ workspace_id: string }>(
      'SELECT DISTINCT workspace_id FROM documents WHERE status = $1 ORDER BY workspace_id',
      [status]
    );

    return rows.map(row => row.workspace_id);
  }

  /**
   * How many ready documents of the workspace have a chunk the model has not embedded: the search with that model
   * does not see such a chunk
   *
   * @param {string} workspaceId
   * @param {number} modelId
   *
   * @returns {Promise<number>}
   */
  async countUnembedded(workspaceId: string, modelId: number): Promise<number> {
    const { rows } = await this.databaseService.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM documents d
       WHERE d.workspace_id = $1 AND d.status = $2
         AND EXISTS (
           SELECT 1
           FROM chunks c
           LEFT JOIN chunk_embeddings e ON e.chunk_id = c.id AND e.model_id = $3
           WHERE c.document_id = d.id AND e.chunk_id IS NULL
         )`,
      [workspaceId, DocumentStatusEnum.READY, modelId]
    );

    return rows[0]?.count ?? 0;
  }

  /**
   * Another document of the workspace with the same file content
   *
   * @param {string} workspaceId
   * @param {string} fileHash
   * @param {string} sourceFile
   *
   * @returns {Promise<IDuplicateDocument | null>}
   */
  async findDuplicate(workspaceId: string, fileHash: string, sourceFile: string): Promise<IDuplicateDocument | null> {
    const { rows } = await this.databaseService.query<IDuplicateDocument>(
      `SELECT source_file FROM documents WHERE workspace_id = $1 AND file_hash = $2 AND source_file <> $3 LIMIT 1`,
      [workspaceId, fileHash, sourceFile]
    );

    return rows[0] ?? null;
  }

  /**
   * Embeddings of the model for the current version of a document, by content hash, so that unchanged chunks
   * of a new version are not embedded again
   *
   * @param {string} workspaceId
   * @param {string} sourceFile
   * @param {number} modelId
   *
   * @returns {Promise<Map<string, number[]>>}
   */
  async readEmbeddingCache(workspaceId: string, sourceFile: string, modelId: number): Promise<Map<string, number[]>> {
    const { rows } = await this.databaseService.query<{ content_hash: string; embedding: number[] }>(
      `SELECT c.content_hash, e.embedding
       FROM documents d
       JOIN chunks c ON c.document_id = d.id
       JOIN chunk_embeddings e ON e.chunk_id = c.id AND e.model_id = $3
       WHERE d.workspace_id = $1 AND d.source_file = $2`,
      [workspaceId, sourceFile, modelId]
    );

    return new Map(rows.map(row => [row.content_hash, row.embedding]));
  }

  /**
   * Stores a new version of the document — the row of the same file name is updated, so its id stays the same —
   * and replaces its categories, chunks and embeddings, in one transaction. Embeddings of other models are kept for the chunks whose content hash did not change: the hash covers the whole
   * embedding input, so such a vector is still valid, and indexing with one model never wipes another one
   *
   * @param {IDocumentReplacement} replacement
   *
   * @returns {Promise<string>} Document id
   */
  async replace(replacement: IDocumentReplacement): Promise<string> {
    return this.databaseService.transaction(async client => {
      const { rows: kept } = await client.query<{ content_hash: string; model_id: number; embedding: string }>(
        `SELECT c.content_hash, e.model_id, e.embedding::text AS embedding
         FROM documents d
         JOIN chunks c ON c.document_id = d.id
         JOIN chunk_embeddings e ON e.chunk_id = c.id AND e.model_id <> $3
         WHERE d.workspace_id = $1 AND d.source_file = $2`,
        [replacement.workspaceId, replacement.sourceFile, replacement.modelId]
      );

      const categories = await this.upsertCategories(client, replacement.workspaceId, replacement.categories);
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO documents (workspace_id, source_file, title, category, languages, file_hash, page_count, status, appliance)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (workspace_id, source_file) DO UPDATE
         SET title = EXCLUDED.title, category = EXCLUDED.category, languages = EXCLUDED.languages, file_hash = EXCLUDED.file_hash,
             page_count = EXCLUDED.page_count, status = EXCLUDED.status, appliance = EXCLUDED.appliance, error = NULL, updated_at = now()
         RETURNING id`,
        [
          replacement.workspaceId,
          replacement.sourceFile,
          replacement.title,
          categories[0]?.name,
          [...replacement.languages],
          replacement.fileHash,
          replacement.pageCount,
          DocumentStatusEnum.READY,
          replacement.appliance
        ]
      );
      const documentId = rows[0]?.id as string;

      await this.linkCategories(client, replacement.workspaceId, documentId, categories);
      await client.query('DELETE FROM chunks WHERE document_id = $1', [documentId]);

      const chunkIds = await this.insertChunks(client, documentId, replacement.chunks);

      await client.query(
        `INSERT INTO chunk_embeddings (chunk_id, model_id, embedding)
         SELECT chunk_id, $2, embedding::vector
         FROM unnest($1::bigint[], $3::text[]) AS t (chunk_id, embedding)`,
        [chunkIds, replacement.modelId, replacement.chunks.map(chunk => toSql([...chunk.embedding]) as string)]
      );
      await client.query(
        `INSERT INTO chunk_embeddings (chunk_id, model_id, embedding)
         SELECT DISTINCT ON (c.id, k.model_id) c.id, k.model_id, k.embedding::vector
         FROM unnest($2::text[], $3::smallint[], $4::text[]) AS k (content_hash, model_id, embedding)
         JOIN chunks c ON c.document_id = $1 AND c.content_hash = k.content_hash`,
        [documentId, kept.map(row => row.content_hash), kept.map(row => row.model_id), kept.map(row => row.embedding)]
      );

      return documentId;
    });
  }

  /**
   * Stores the kind of product of a document of the workspace whose chunks already carry it: named now for a file
   * indexed before it was stored, it gives the same embedded text, and the next indexing reuses it instead of asking
   * the model again
   *
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {string | null} appliance
   *
   * @returns {Promise<void>}
   */
  async updateAppliance(workspaceId: string, documentId: string, appliance: string | null): Promise<void> {
    await this.databaseService.query('UPDATE documents SET appliance = $3 WHERE workspace_id = $1 AND id = $2', [
      workspaceId,
      documentId,
      appliance
    ]);
  }

  /**
   * Makes the categories, in their order, the only ones of a document of the workspace, in one transaction; the chunks
   * and their vectors stay, as categories never reach the embedded text
   *
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {string[]} categories
   *
   * @returns {Promise<void>}
   */
  async replaceCategories(workspaceId: string, documentId: string, categories: readonly string[]): Promise<void> {
    await this.databaseService.transaction(async client => this.writeCategories(client, workspaceId, documentId, categories));
  }

  /**
   * Makes the categories, in their order, the only ones of a document of the workspace unless it is being processed,
   * in one transaction. The row of the document is locked first: the ingestion worker marks a document processing
   * before it reads its categories, so it either waits for this change and reads the new categories, or has marked
   * the document already and the change is refused instead of being overwritten when the worker stores its result.
   * The chunks and their vectors stay
   *
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {string[]} categories
   *
   * @returns {Promise<DocumentStatusEnum | null>} The status of the document, nothing changed when it is processing;
   * null when the workspace has no such document
   */
  async updateCategories(workspaceId: string, documentId: string, categories: readonly string[]): Promise<DocumentStatusEnum | null> {
    return this.databaseService.transaction(async client => {
      const { rows } = await client.query<{ status: DocumentStatusEnum }>(
        'SELECT status FROM documents WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
        [workspaceId, documentId]
      );
      const status = rows[0]?.status;

      if (status === undefined) {
        return null;
      }

      if (status !== DocumentStatusEnum.PROCESSING) {
        await this.writeCategories(client, workspaceId, documentId, categories);
      }

      return status;
    });
  }

  /**
   * File names of the workspace's documents that start with the prefix
   *
   * @param {string} workspaceId
   * @param {string} prefix
   *
   * @returns {Promise<string[]>}
   */
  async findSourceFilesStartingWith(workspaceId: string, prefix: string): Promise<string[]> {
    const { rows } = await this.databaseService.query<{ source_file: string }>(
      'SELECT source_file FROM documents WHERE workspace_id = $1 AND starts_with(source_file, $2)',
      [workspaceId, prefix]
    );

    return rows.map(row => row.source_file);
  }

  /**
   * Registers an upload as a new document waiting for processing, with its categories, in one transaction. A document
   * of the same file name is never touched: an upload is identified by its content, so the name must be free. A new
   * category stays even when the name is taken: a category without documents is never listed. RETURNING runs before
   * the links exist, so the categories of the answer come from the links just made
   *
   * @param {IPendingDocument} pending
   *
   * @returns {Promise<IDocument | null>} Null when the workspace already has a document of the name
   */
  async createPending(pending: IPendingDocument): Promise<IDocument | null> {
    return this.databaseService.transaction(async client => {
      const categories = await this.upsertCategories(client, pending.workspaceId, pending.categories);
      const { rows } = await client.query<IDocumentRow>(
        `INSERT INTO documents (workspace_id, source_file, title, category, file_hash, status)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (workspace_id, source_file) DO NOTHING
         RETURNING ${DOCUMENT_COLUMNS}`,
        [pending.workspaceId, pending.sourceFile, pending.title, categories[0]?.name, pending.fileHash, DocumentStatusEnum.PENDING]
      );
      const row = rows[0];

      if (row === undefined) {
        return null;
      }

      await this.linkCategories(client, pending.workspaceId, row.id, categories);

      return { ...toDocument(row), categories: categories.map(category => category.name) };
    });
  }

  /**
   * A document of the workspace by id
   *
   * @param {string} workspaceId
   * @param {string} documentId
   *
   * @returns {Promise<IDocument | null>}
   */
  async findById(workspaceId: string, documentId: string): Promise<IDocument | null> {
    const { rows } = await this.databaseService.query<IDocumentRow>(
      `SELECT ${DOCUMENT_COLUMNS} FROM documents WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, documentId]
    );

    return rows[0] === undefined ? null : toDocument(rows[0]);
  }

  /**
   * File name and content hash of a document of the workspace, in any processing state
   *
   * @param {string} workspaceId
   * @param {string} documentId
   *
   * @returns {Promise<IDocumentFile | null>}
   */
  async findFile(workspaceId: string, documentId: string): Promise<IDocumentFile | null> {
    const { rows } = await this.databaseService.query<IDocumentFile>(
      'SELECT source_file, file_hash FROM documents WHERE workspace_id = $1 AND id = $2',
      [workspaceId, documentId]
    );

    return rows[0] ?? null;
  }

  /**
   * Documents of the workspace, the newest first
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<IDocument[]>}
   */
  async findAll(workspaceId: string): Promise<IDocument[]> {
    const { rows } = await this.databaseService.query<IDocumentRow>(
      `SELECT ${DOCUMENT_COLUMNS} FROM documents WHERE workspace_id = $1 ORDER BY created_at DESC, id`,
      [workspaceId]
    );

    return rows.map(toDocument);
  }

  /**
   * Deletes a document of the workspace with its chunks and embeddings (cascade)
   *
   * @param {string} workspaceId
   * @param {string} documentId
   *
   * @returns {Promise<boolean>} Whether a document was deleted
   */
  async delete(workspaceId: string, documentId: string): Promise<boolean> {
    const { rowCount } = await this.databaseService.query('DELETE FROM documents WHERE workspace_id = $1 AND id = $2', [
      workspaceId,
      documentId
    ]);

    return rowCount === 1;
  }

  /**
   * A document of the workspace with this file content
   *
   * @param {string} workspaceId
   * @param {string} fileHash
   *
   * @returns {Promise<IDocument | null>}
   */
  async findByHash(workspaceId: string, fileHash: string): Promise<IDocument | null> {
    const { rows } = await this.databaseService.query<IDocumentRow>(
      `SELECT ${DOCUMENT_COLUMNS} FROM documents WHERE workspace_id = $1 AND file_hash = $2`,
      [workspaceId, fileHash]
    );

    return rows[0] === undefined ? null : toDocument(rows[0]);
  }

  /**
   * Sets the processing state of a document
   *
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {DocumentStatusEnum} status
   * @param {string | null} error Why processing failed
   *
   * @returns {Promise<void>}
   */
  async updateStatus(workspaceId: string, documentId: string, status: DocumentStatusEnum, error: string | null = null): Promise<void> {
    await this.databaseService.query(
      'UPDATE documents SET status = $3, error = $4, updated_at = now() WHERE workspace_id = $1 AND id = $2',
      [workspaceId, documentId, status, error]
    );
  }

  /**
   * Creates the categories the workspace does not have yet and gives every given one under the spelling the workspace
   * stores, in the order given, each once: names are compared case-insensitively, so "tv" and "TV" are one category.
   * Two uploads creating the same category at once cannot make two of it: the unique index of the workspace and the
   * lower-cased name settles the race
   *
   * @param {PoolClient} client
   * @param {string} workspaceId
   * @param {string[]} names
   *
   * @returns {Promise<IStoredCategory[]>}
   */
  private async upsertCategories(client: PoolClient, workspaceId: string, names: readonly string[]): Promise<IStoredCategory[]> {
    await client.query(
      `INSERT INTO categories (workspace_id, name)
       SELECT $1, name FROM unnest($2::text[]) WITH ORDINALITY AS t (name, position) ORDER BY position
       ON CONFLICT (workspace_id, lower(name)) DO NOTHING`,
      [workspaceId, [...names]]
    );

    const { rows } = await client.query<IStoredCategory>(
      `SELECT c.id::text AS id, c.name
       FROM categories c
       JOIN unnest($2::text[]) WITH ORDINALITY AS t (name, position) ON lower(t.name) = lower(c.name)
       WHERE c.workspace_id = $1
       GROUP BY c.id, c.name
       ORDER BY min(t.position)`,
      [workspaceId, [...names]]
    );

    return rows;
  }

  /**
   * Stores the categories the workspace does not have yet and makes the given ones the only ones of the document
   *
   * @param {PoolClient} client
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {string[]} categories
   *
   * @returns {Promise<void>}
   */
  private async writeCategories(client: PoolClient, workspaceId: string, documentId: string, categories: readonly string[]): Promise<void> {
    const stored = await this.upsertCategories(client, workspaceId, categories);

    await client.query('UPDATE documents SET category = $3, updated_at = now() WHERE workspace_id = $1 AND id = $2', [
      workspaceId,
      documentId,
      stored[0]?.name
    ]);
    await this.linkCategories(client, workspaceId, documentId, stored);
  }

  /**
   * Makes the categories the only ones of the document, in their order, which is the order they are shown in
   *
   * @param {PoolClient} client
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {IStoredCategory[]} categories
   *
   * @returns {Promise<void>}
   */
  private async linkCategories(
    client: PoolClient,
    workspaceId: string,
    documentId: string,
    categories: readonly IStoredCategory[]
  ): Promise<void> {
    await client.query('DELETE FROM document_categories WHERE workspace_id = $1 AND document_id = $2', [workspaceId, documentId]);
    await client.query(
      `INSERT INTO document_categories (document_id, category_id, workspace_id, position)
       SELECT $2, category_id, $1, (position - 1)::smallint FROM unnest($3::bigint[]) WITH ORDINALITY AS t (category_id, position)`,
      [workspaceId, documentId, categories.map(category => category.id)]
    );
  }

  /**
   * Inserts the chunks of a document with one statement
   *
   * @param {PoolClient} client
   * @param {string} documentId
   * @param {IStoredChunk[]} chunks
   *
   * @returns {Promise<string[]>} Chunk ids in the order of the chunks
   */
  private async insertChunks(client: PoolClient, documentId: string, chunks: readonly IStoredChunk[]): Promise<string[]> {
    const { rows } = await client.query<{ id: string; chunk_index: number }>(
      `INSERT INTO chunks (document_id, chunk_index, content, language, page_from, page_to, section, chunk_type, token_count, content_hash)
       SELECT $1, *
       FROM unnest($2::int[], $3::text[], $4::text[], $5::int[], $6::int[], $7::text[], $8::text[], $9::int[], $10::text[])
       RETURNING id, chunk_index`,
      [
        documentId,
        chunks.map(chunk => chunk.index),
        chunks.map(chunk => chunk.content),
        chunks.map(chunk => chunk.language),
        chunks.map(chunk => chunk.pageFrom),
        chunks.map(chunk => chunk.pageTo),
        chunks.map(chunk => chunk.section),
        chunks.map(chunk => chunk.type),
        chunks.map(chunk => chunk.tokenCount),
        chunks.map(chunk => chunk.contentHash)
      ]
    );
    const idByIndex = new Map(rows.map(row => [row.chunk_index, row.id]));

    return chunks.map(chunk => idByIndex.get(chunk.index) as string);
  }
}
