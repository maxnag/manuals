import { Injectable } from '@nestjs/common';
import { toSql } from 'pgvector/pg';

import { DocumentStatusEnum, ICategory } from '@manuals/shared';

import { SEARCH_ITERATIVE_SCAN } from '../../../constants';
import { DatabaseService } from '../../database/services/database.service';
import { ILanguageUsage } from '../interfaces/language-usage.interface';
import { ICandidateChunk, IVectorSearchQuery } from '../interfaces/search.interface';

/**
 * Condition that the document `d` has every category of a text array parameter, compared case-insensitively, each
 * category counted once; an empty array matches every document. The subquery is not correlated with `d`: it reads the
 * links of the workspace once and the planner hashes its result
 *
 * @param {string} workspaceParameter Placeholder of the workspace id, e.g. "$2"
 * @param {string} categoriesParameter Placeholder of the categories, e.g. "$4"
 *
 * @returns {string}
 */
const documentHasCategories = (workspaceParameter: string, categoriesParameter: string): string =>
  `(cardinality(${categoriesParameter}::text[]) = 0 OR d.id IN (
     SELECT dc.document_id
     FROM document_categories dc
     JOIN categories k ON k.id = dc.category_id
     WHERE dc.workspace_id = ${workspaceParameter}
       AND lower(k.name) IN (SELECT lower(s.name) FROM unnest(${categoriesParameter}::text[]) AS s (name))
     GROUP BY dc.document_id
     HAVING count(*) = (SELECT count(DISTINCT lower(s.name)) FROM unnest(${categoriesParameter}::text[]) AS s (name))
   ))`;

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
   * Categories of the documents of a workspace in any processing state, alphabetically, a category without documents
   * never. With selected categories, a facet over the documents that have all of them: the selected categories
   * themselves, marked, each counting those documents (0 when no document has all of them, so a selected category is
   * missing only when it has no documents at all), and the other categories of those documents with their count
   *
   * @param {string} workspaceId
   * @param {string[]} selected
   *
   * @returns {Promise<ICategory[]>}
   */
  async findCategories(workspaceId: string, selected: readonly string[]): Promise<ICategory[]> {
    const { rows } = await this.databaseService.query<ICategory>(
      `WITH matching AS (
         SELECT d.id, d.languages
         FROM documents d
         WHERE d.workspace_id = $1 AND ${documentHasCategories('$1', '$2')}
       ),
       wanted AS (
         SELECT DISTINCT lower(s.name) AS name FROM unnest($2::text[]) AS s (name)
       )
       SELECT k.name AS category, count(DISTINCT m.id)::int AS documents,
              array_remove(array_agg(DISTINCT l.language ORDER BY l.language), NULL) AS languages,
              lower(k.name) IN (SELECT name FROM wanted) AS selected
       FROM categories k
       JOIN document_categories dc ON dc.category_id = k.id
       LEFT JOIN matching m ON m.id = dc.document_id
       LEFT JOIN LATERAL unnest(m.languages) AS l (language) ON true
       WHERE k.workspace_id = $1
       GROUP BY k.id, k.name
       HAVING count(DISTINCT m.id) > 0 OR lower(k.name) IN (SELECT name FROM wanted)
       ORDER BY k.name`,
      [workspaceId, [...selected]]
    );

    return rows;
  }

  /**
   * Languages of the ready chunks of a workspace with the number of chunks in each, the most frequent first
   *
   * @param {string} workspaceId
   * @param {string[]} categories Restricts the count to the documents that have all of them
   *
   * @returns {Promise<ILanguageUsage[]>}
   */
  async findLanguages(workspaceId: string, categories: readonly string[]): Promise<ILanguageUsage[]> {
    const { rows } = await this.databaseService.query<ILanguageUsage>(
      `SELECT c.language, count(*)::int AS chunks
       FROM chunks c
       JOIN documents d ON d.id = c.document_id
       WHERE d.workspace_id = $1
         AND d.status = $2
         AND ${documentHasCategories('$1', '$3')}
         AND c.language IS NOT NULL
       GROUP BY c.language
       ORDER BY count(*) DESC, c.language`,
      [workspaceId, DocumentStatusEnum.READY, [...categories]]
    );

    return rows;
  }

  /**
   * Nearest ready chunks of one workspace by cosine distance, nearest first.
   * The model id and the dimensions are written into the statement as literals: with `model_id = $N` the generic plan
   * cannot match the predicate of the partial HNSW index `WHERE model_id = <id>` and falls back to a full scan, and the
   * ORDER BY must repeat the indexed expression `embedding::vector(<dims>)` exactly. Both are integers checked here.
   * The iterative scan keeps walking the index until LIMIT rows pass the workspace and category filters;
   * its relaxed order is restored by the outer ORDER BY, which also reads the categories of the found rows only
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
           SELECT c.id::text AS "id", d.id AS "documentId", d.source_file AS "sourceFile", d.title, d.appliance,
                  c.content, c.language, c.page_from AS "pageFrom", c.page_to AS "pageTo", c.section,
                  c.chunk_type AS "chunkType", e.embedding::vector(${dims}) AS embedding,
                  e.embedding::vector(${dims}) <=> $1::vector(${dims}) AS distance
           FROM chunk_embeddings e
           JOIN chunks c ON c.id = e.chunk_id
           JOIN documents d ON d.id = c.document_id
           WHERE e.model_id = ${modelId}
             AND d.workspace_id = $2
             AND d.status = $3
             AND ${documentHasCategories('$2', '$4')}
           ORDER BY e.embedding::vector(${dims}) <=> $1::vector(${dims})
           LIMIT $5
         )
         SELECT n.*, 1 - n.distance AS score,
                (SELECT coalesce(array_agg(k.name ORDER BY dc.position), '{}')
                 FROM document_categories dc JOIN categories k ON k.id = dc.category_id
                 WHERE dc.document_id = n."documentId") AS categories
         FROM nearest n
         ORDER BY n.distance`,
        [toSql([...query.vector]), query.workspaceId, DocumentStatusEnum.READY, [...query.categories], query.limit]
      );

      return rows.map(({ distance: _distance, ...chunk }) => chunk);
    });
  }
}
