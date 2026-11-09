import { Injectable } from '@nestjs/common';
import { toSql } from 'pgvector/pg';

import { DocumentStatusEnum, ICategory } from '@manuals/shared';

import { SEARCH_ITERATIVE_SCAN } from '../../../constants';
import { DatabaseService } from '../../database/services/database.service';
import { ICandidateChunk, IVectorSearchQuery } from '../interfaces/search.interface';

/**
 * Vector search repository
 */
@Injectable()
export class SearchRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Id of an embedding model; null when no document has been embedded with it yet
   *
   * @param {string} provider
   * @param {string} model
   * @param {number} dims
   *
   * @returns {Promise<number | null>}
   */
  async findEmbeddingModelId(provider: string, model: string, dims: number): Promise<number | null> {
    const { rows } = await this.databaseService.query<{ id: number }>(
      'SELECT id FROM embedding_models WHERE provider = $1 AND model = $2 AND dims = $3',
      [provider, model, dims]
    );

    return rows[0]?.id ?? null;
  }

  /**
   * Categories of the ready documents of a workspace, alphabetically
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<ICategory[]>}
   */
  async findCategories(workspaceId: string): Promise<ICategory[]> {
    const { rows } = await this.databaseService.query<ICategory>(
      `SELECT d.category, count(DISTINCT d.id)::int AS documents,
              array_remove(array_agg(DISTINCT l.language ORDER BY l.language), NULL) AS languages
       FROM documents d
       LEFT JOIN LATERAL unnest(d.languages) AS l (language) ON true
       WHERE d.workspace_id = $1 AND d.status = $2
       GROUP BY d.category
       ORDER BY d.category`,
      [workspaceId, DocumentStatusEnum.READY]
    );

    return rows;
  }

  /**
   * Languages of the ready chunks of a workspace, the most frequent first
   *
   * @param {string} workspaceId
   * @param {string} category Restricts the count to one category
   *
   * @returns {Promise<string[]>}
   */
  async findLanguages(workspaceId: string, category?: string): Promise<string[]> {
    const { rows } = await this.databaseService.query<{ language: string }>(
      `SELECT c.language
       FROM chunks c
       JOIN documents d ON d.id = c.document_id
       WHERE d.workspace_id = $1
         AND d.status = $2
         AND ($3::text IS NULL OR d.category = $3)
         AND c.language IS NOT NULL
       GROUP BY c.language
       ORDER BY count(*) DESC, c.language`,
      [workspaceId, DocumentStatusEnum.READY, category ?? null]
    );

    return rows.map(row => row.language);
  }

  /**
   * Nearest ready chunks of one workspace by cosine distance, nearest first.
   * The model id and the dimensions are written into the statement as literals: with `model_id = $N` the generic plan
   * cannot match the predicate of the partial HNSW index `WHERE model_id = <id>` and falls back to a full scan, and the
   * ORDER BY must repeat the indexed expression `embedding::vector(<dims>)` exactly. Both are integers checked here.
   * The iterative scan keeps walking the index until LIMIT rows pass the workspace and category filters;
   * its relaxed order is restored by the outer ORDER BY
   *
   * @param {IVectorSearchQuery} query
   *
   * @throws {Error} If the model id or the dimensions are not positive integers
   *
   * @returns {Promise<ICandidateChunk[]>}
   */
  async findNearest(query: IVectorSearchQuery): Promise<ICandidateChunk[]> {
    const { modelId, dims } = query;

    if (!Number.isInteger(modelId) || modelId < 1 || !Number.isInteger(dims) || dims < 1) {
      throw new Error(`Invalid embedding model ${modelId} (${dims} dims)`);
    }

    return this.databaseService.transaction(async client => {
      await client.query(`SELECT set_config('hnsw.iterative_scan', $1, true), set_config('hnsw.ef_search', $2, true)`, [
        SEARCH_ITERATIVE_SCAN,
        String(query.limit)
      ]);

      const { rows } = await client.query<ICandidateChunk & { distance: number }>(
        `WITH nearest AS MATERIALIZED (
           SELECT c.id::text AS "id", d.id AS "documentId", d.source_file AS "sourceFile", d.title, d.category,
                  c.content, c.language, c.page_from AS "pageFrom", c.page_to AS "pageTo", c.section,
                  c.chunk_type AS "chunkType", e.embedding::vector(${dims}) AS embedding,
                  e.embedding::vector(${dims}) <=> $1::vector(${dims}) AS distance
           FROM chunk_embeddings e
           JOIN chunks c ON c.id = e.chunk_id
           JOIN documents d ON d.id = c.document_id
           WHERE e.model_id = ${modelId}
             AND d.workspace_id = $2
             AND d.status = $3
             AND ($4::text IS NULL OR d.category = $4)
           ORDER BY e.embedding::vector(${dims}) <=> $1::vector(${dims})
           LIMIT $5
         )
         SELECT *, 1 - distance AS score FROM nearest ORDER BY distance`,
        [toSql([...query.vector]), query.workspaceId, DocumentStatusEnum.READY, query.category ?? null, query.limit]
      );

      return rows.map(({ distance: _distance, ...chunk }) => chunk);
    });
  }
}
