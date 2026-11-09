import { Injectable } from '@nestjs/common';
import { PoolClient } from 'pg';
import { toSql } from 'pgvector/pg';

import { DocumentStatusEnum } from '@manuals/shared';

import { DatabaseService } from '../../database/services/database.service';
import { IDocumentReplacement, IDocumentState, IDuplicateDocument, IStoredChunk } from '../interfaces/document-storage.interface';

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
   * Stored state of a ready document: its file hash, chunk hashes and how many chunks the model has embedded
   *
   * @param {string} workspaceId
   * @param {string} sourceFile
   * @param {number} modelId
   *
   * @returns {Promise<IDocumentState | null>}
   */
  async findState(workspaceId: string, sourceFile: string, modelId: number): Promise<IDocumentState | null> {
    const { rows } = await this.databaseService.query<IDocumentState>(
      `SELECT d.id, d.file_hash, count(c.id)::int AS chunk_count, count(e.chunk_id)::int AS embedded_count,
              coalesce(array_agg(c.content_hash ORDER BY c.chunk_index) FILTER (WHERE c.id IS NOT NULL), '{}') AS content_hashes
       FROM documents d
       LEFT JOIN chunks c ON c.document_id = d.id
       LEFT JOIN chunk_embeddings e ON e.chunk_id = c.id AND e.model_id = $3
       WHERE d.workspace_id = $1 AND d.source_file = $2 AND d.status = $4
       GROUP BY d.id`,
      [workspaceId, sourceFile, modelId, DocumentStatusEnum.READY]
    );

    return rows[0] ?? null;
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
   * Replaces every version of the document with the new one, its chunks and embeddings, in one transaction.
   * Embeddings of other models are kept for the chunks whose content hash did not change: the hash covers the whole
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

      await client.query('DELETE FROM documents WHERE workspace_id = $1 AND source_file = $2', [
        replacement.workspaceId,
        replacement.sourceFile
      ]);

      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO documents (workspace_id, source_file, title, category, languages, file_hash, page_count, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          replacement.workspaceId,
          replacement.sourceFile,
          replacement.title,
          replacement.category,
          [...replacement.languages],
          replacement.fileHash,
          replacement.pageCount,
          DocumentStatusEnum.READY
        ]
      );
      const documentId = rows[0]?.id as string;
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
