import { Injectable } from '@nestjs/common';

import { LowestReasoningEffortEnum, MaxTokensParameterEnum, ModelKindEnum } from '@manuals/shared';

import { DatabaseService } from '../../database/services/database.service';
import { IChatModelCapabilities } from '../interfaces/chat-model-capabilities.interface';
import { IEmbeddingCalibration } from '../interfaces/embedding-calibration.interface';
import { IKeyChatModel, IKeyProvider } from '../interfaces/provider-key.interface';

/**
 * Provider that takes user keys with its default embedding model, as the database returns it
 */
interface IKeyProviderRow {
  /**
   * Provider id
   *
   * @var {number}
   */
  readonly id: number;

  /**
   * Provider code
   *
   * @var {string}
   */
  readonly code: string;

  /**
   * Provider name shown to users
   *
   * @var {string}
   */
  readonly name: string;

  /**
   * Default embedding model name
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Dimensions of the embedding model
   *
   * @var {number}
   */
  readonly dims: number;

  /**
   * Query instruction of an asymmetric embedding model
   *
   * @var {string | null}
   */
  readonly query_instruction: string | null;

  /**
   * Calibrated similarity threshold of the embedding model
   *
   * @var {number}
   */
  readonly score_threshold: number;

  /**
   * Translation similarity of the embedding model; null — the server default
   *
   * @var {number | null}
   */
  readonly duplicate_similarity: number | null;

  /**
   * USD per 1M input tokens of the embedding model; NUMERIC comes back as a string
   *
   * @var {string | null}
   */
  readonly price_input: string | null;
}

/**
 * Selectable chat model, as the database returns it; NUMERIC comes back as a string
 */
interface IChatModelRow {
  /**
   * Chat model id
   *
   * @var {number}
   */
  readonly id: number;

  /**
   * Provider of the chat model
   *
   * @var {number}
   */
  readonly provider_id: number;

  /**
   * Chat model name
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Chat model name shown to users
   *
   * @var {string}
   */
  readonly label: string;

  /**
   * Whether the chat model is the default of its provider
   *
   * @var {boolean}
   */
  readonly is_default: boolean;

  /**
   * Name of the output token limit of the chat model
   *
   * @var {MaxTokensParameterEnum}
   */
  readonly max_tokens_parameter: MaxTokensParameterEnum;

  /**
   * Whether the chat model accepts reasoning_effort
   *
   * @var {boolean}
   */
  readonly supports_reasoning_effort: boolean;

  /**
   * Whether the chat model accepts temperature
   *
   * @var {boolean}
   */
  readonly supports_temperature: boolean;

  /**
   * reasoning_effort the chat model takes for "no reasoning"
   *
   * @var {LowestReasoningEffortEnum}
   */
  readonly lowest_reasoning_effort: LowestReasoningEffortEnum;

  /**
   * USD per 1M input tokens; NUMERIC comes back as a string
   *
   * @var {string}
   */
  readonly price_input: string;

  /**
   * USD per 1M cached input tokens; NUMERIC comes back as a string
   *
   * @var {string | null}
   */
  readonly price_cached_input: string | null;

  /**
   * USD per 1M output tokens; NUMERIC comes back as a string
   *
   * @var {string}
   */
  readonly price_output: string;
}

/**
 * Model catalog repository: chat and embedding models of every provider
 */
@Injectable()
export class ModelRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Registers an embedding model (idempotent) and makes sure its partial expression HNSW index exists.
   * DDL takes no bind parameters, so the id and the dimensions are written into the statement — both are integers
   * read from the database and checked before that
   *
   * @param {string} provider Provider code, e.g. "ollama"
   * @param {string} model
   * @param {number} dims
   *
   * @throws {Error} If the provider is unknown or the database returns no integer id
   *
   * @returns {Promise<number>} Model id
   */
  async ensureEmbeddingModel(provider: string, model: string, dims: number): Promise<number> {
    const { rows } = await this.databaseService.query<{ id: number }>(
      `INSERT INTO models (provider_id, kind, model, dims)
       SELECT id, $2, $3, $4 FROM providers WHERE code = $1
       ON CONFLICT ON CONSTRAINT models_provider_kind_model_dims_key DO UPDATE SET model = EXCLUDED.model
       RETURNING id`,
      [provider, ModelKindEnum.EMBEDDING, model, dims]
    );
    const id = rows[0]?.id;

    if (id === undefined || !Number.isInteger(id) || !Number.isInteger(dims)) {
      throw new Error(`Cannot register embedding model ${provider}/${model} (${dims} dims): unknown provider?`);
    }

    await this.databaseService.query(
      `CREATE INDEX IF NOT EXISTS chunk_embeddings_model_${id}_hnsw_idx
       ON chunk_embeddings USING hnsw ((embedding::vector(${dims})) vector_cosine_ops)
       WHERE model_id = ${id}`
    );

    return id;
  }

  /**
   * Id of an embedding model; null when it has never been registered, i.e. no document has been embedded with it
   *
   * @param {string} provider Provider code
   * @param {string} model
   * @param {number} dims
   *
   * @returns {Promise<number | null>}
   */
  async findEmbeddingModelId(provider: string, model: string, dims: number): Promise<number | null> {
    const { rows } = await this.databaseService.query<{ id: number }>(
      `SELECT m.id
       FROM models m
       JOIN providers p ON p.id = m.provider_id
       WHERE p.code = $1 AND m.kind = $2 AND m.model = $3 AND m.dims = $4`,
      [provider, ModelKindEnum.EMBEDDING, model, dims]
    );

    return rows[0]?.id ?? null;
  }

  /**
   * Calibrated retrieval settings of an embedding model; null when the model is not in the catalog
   *
   * @param {string} provider Provider code
   * @param {string} model
   * @param {number} dims
   *
   * @returns {Promise<IEmbeddingCalibration | null>}
   */
  async findEmbeddingCalibration(provider: string, model: string, dims: number): Promise<IEmbeddingCalibration | null> {
    const { rows } = await this.databaseService.query<{ score_threshold: number | null; duplicate_similarity: number | null }>(
      `SELECT m.score_threshold, m.duplicate_similarity
       FROM models m
       JOIN providers p ON p.id = m.provider_id
       WHERE p.code = $1 AND m.kind = $2 AND m.model = $3 AND m.dims = $4`,
      [provider, ModelKindEnum.EMBEDDING, model, dims]
    );
    const row = rows[0];

    return row === undefined ? null : { scoreThreshold: row.score_threshold, duplicateSimilarity: row.duplicate_similarity };
  }

  /**
   * What a chat model accepts; null when the model is not in the catalog
   *
   * @param {string} provider Provider code
   * @param {string} model
   *
   * @returns {Promise<IChatModelCapabilities | null>}
   */
  async findChatCapabilities(provider: string, model: string): Promise<IChatModelCapabilities | null> {
    const { rows } = await this.databaseService.query<
      Pick<IChatModelRow, 'max_tokens_parameter' | 'supports_reasoning_effort' | 'supports_temperature' | 'lowest_reasoning_effort'>
    >(
      `SELECT m.max_tokens_parameter, m.supports_reasoning_effort, m.supports_temperature, m.lowest_reasoning_effort
       FROM models m
       JOIN providers p ON p.id = m.provider_id
       WHERE p.code = $1 AND m.kind = $2 AND m.model = $3`,
      [provider, ModelKindEnum.CHAT, model]
    );
    const row = rows[0];

    return row === undefined
      ? null
      : {
          maxTokensParameter: row.max_tokens_parameter,
          supportsReasoningEffort: row.supports_reasoning_effort,
          supportsTemperature: row.supports_temperature,
          lowestReasoningEffort: row.lowest_reasoning_effort
        };
  }

  /**
   * Providers a user can store a key of: they take keys and their default embedding model is calibrated (without
   * a threshold the "not found" guardrail would not work). Each comes with the chat models users can pick, cheapest first
   *
   * @returns {Promise<IKeyProvider[]>}
   */
  async findKeyProviders(): Promise<IKeyProvider[]> {
    const { rows: providers } = await this.databaseService.query<IKeyProviderRow>(
      `SELECT p.id, p.code, p.name, e.model, e.dims, e.query_instruction, e.score_threshold, e.duplicate_similarity, e.price_input
       FROM providers p
       JOIN models e ON e.provider_id = p.id AND e.kind = $1 AND e.is_default AND e.score_threshold IS NOT NULL
       WHERE p.byok_enabled
       ORDER BY p.name`,
      [ModelKindEnum.EMBEDDING]
    );

    if (providers.length === 0) {
      return [];
    }

    const { rows: chatModels } = await this.databaseService.query<IChatModelRow>(
      `SELECT id, provider_id, model, COALESCE(label, model) AS label, is_default, max_tokens_parameter,
              supports_reasoning_effort, supports_temperature, lowest_reasoning_effort, price_input, price_cached_input, price_output
       FROM models
       WHERE kind = $1 AND selectable AND provider_id = ANY($2::smallint[])
         AND price_input IS NOT NULL AND price_output IS NOT NULL
       ORDER BY price_input, id`,
      [ModelKindEnum.CHAT, providers.map(provider => provider.id)]
    );

    return providers.map(provider => ({
      id: provider.id,
      code: provider.code,
      name: provider.name,
      embeddingModel: {
        model: provider.model,
        dims: provider.dims,
        queryInstruction: provider.query_instruction,
        scoreThreshold: provider.score_threshold,
        duplicateSimilarity: provider.duplicate_similarity,
        priceInput: provider.price_input === null ? 0 : +provider.price_input,
        priceCachedInput: null,
        priceOutput: null
      },
      chatModels: chatModels.filter(row => row.provider_id === provider.id).map(row => this.toChatModel(row))
    }));
  }

  /**
   * Chat model of a row
   *
   * @param {IChatModelRow} row
   *
   * @returns {IKeyChatModel}
   */
  private toChatModel(row: IChatModelRow): IKeyChatModel {
    return {
      id: row.id,
      model: row.model,
      label: row.label,
      isDefault: row.is_default,
      maxTokensParameter: row.max_tokens_parameter,
      supportsReasoningEffort: row.supports_reasoning_effort,
      supportsTemperature: row.supports_temperature,
      lowestReasoningEffort: row.lowest_reasoning_effort,
      priceInput: +row.price_input,
      priceCachedInput: row.price_cached_input === null ? null : +row.price_cached_input,
      priceOutput: +row.price_output
    };
  }
}
