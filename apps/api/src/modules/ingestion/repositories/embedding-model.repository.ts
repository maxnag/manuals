import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../database/services/database.service';

/**
 * Embedding model repository
 */
@Injectable()
export class EmbeddingModelRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Registers the model (idempotent) and makes sure its partial expression HNSW index exists.
   * DDL takes no bind parameters, so the id and the dimensions are written into the statement — both are integers
   * read from the database and checked before that
   *
   * @param {string} provider
   * @param {string} model
   * @param {number} dims
   *
   * @throws {Error} If the database returns no integer id
   *
   * @returns {Promise<number>} Model id
   */
  async ensureModel(provider: string, model: string, dims: number): Promise<number> {
    const { rows } = await this.databaseService.query<{ id: number }>(
      `INSERT INTO embedding_models (provider, model, dims)
       VALUES ($1, $2, $3)
       ON CONFLICT (provider, model, dims) DO UPDATE SET provider = EXCLUDED.provider
       RETURNING id`,
      [provider, model, dims]
    );
    const id = rows[0]?.id;

    if (id === undefined || !Number.isInteger(id) || !Number.isInteger(dims)) {
      throw new Error(`Cannot register embedding model ${provider}/${model} (${dims} dims)`);
    }

    await this.databaseService.query(
      `CREATE INDEX IF NOT EXISTS chunk_embeddings_model_${id}_hnsw_idx
       ON chunk_embeddings USING hnsw ((embedding::vector(${dims})) vector_cosine_ops)
       WHERE model_id = ${id}`
    );

    return id;
  }
}
