import { Injectable } from '@nestjs/common';

import { LowestReasoningEffortEnum, MaxTokensParameterEnum, ModelKindEnum } from '@manuals/shared';

import { DatabaseService } from '../../database/services/database.service';
import { IEncryptedProviderKey, IProviderKeyBinding, IStoredKey, IWorkspaceProviderKey } from '../interfaces/provider-key.interface';

/**
 * Row of the active key of a workspace with its models, as the database returns it
 */
interface IActiveKeyRow {
  /**
   * Provider id
   *
   * @var {number}
   */
  readonly provider_id: number;

  /**
   * Provider code
   *
   * @var {string}
   */
  readonly provider: string;

  /**
   * Encrypted API key
   *
   * @var {Buffer}
   */
  readonly api_key_ciphertext: Buffer;

  /**
   * Nonce of the encryption
   *
   * @var {Buffer}
   */
  readonly api_key_iv: Buffer;

  /**
   * Authentication tag of the encryption
   *
   * @var {Buffer}
   */
  readonly api_key_tag: Buffer;

  /**
   * Master key version the key is encrypted with
   *
   * @var {number}
   */
  readonly key_version: number;

  /**
   * Last change of the key or the chat model
   *
   * @var {Date}
   */
  readonly updated_at: Date;

  /**
   * Chat model name
   *
   * @var {string}
   */
  readonly chat_model: string;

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
   * Embedding model name
   *
   * @var {string}
   */
  readonly embedding_model: string;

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
}

/**
 * API keys users store for their workspace
 */
@Injectable()
export class ProviderKeyRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * The key a workspace pays with: of a provider that offers keys, whose default embedding model is calibrated.
   * With several keys the most recently changed one wins
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<IWorkspaceProviderKey | null>}
   */
  async findActive(workspaceId: string): Promise<IWorkspaceProviderKey | null> {
    const { rows } = await this.databaseService.query<IActiveKeyRow>(
      `SELECT k.provider_id, p.code AS provider, k.api_key_ciphertext, k.api_key_iv, k.api_key_tag, k.key_version, k.updated_at,
              c.model AS chat_model, c.max_tokens_parameter, c.supports_reasoning_effort, c.supports_temperature, c.lowest_reasoning_effort,
              e.model AS embedding_model, e.dims, e.query_instruction, e.score_threshold, e.duplicate_similarity
       FROM workspace_provider_keys k
       JOIN providers p ON p.id = k.provider_id AND p.byok_enabled
       JOIN models c ON c.id = k.chat_model_id AND c.kind = $2
       JOIN models e ON e.provider_id = k.provider_id AND e.kind = $3 AND e.is_default AND e.score_threshold IS NOT NULL
       WHERE k.workspace_id = $1
       ORDER BY k.updated_at DESC
       LIMIT 1`,
      [workspaceId, ModelKindEnum.CHAT, ModelKindEnum.EMBEDDING]
    );
    const row = rows[0];

    if (row === undefined) {
      return null;
    }

    return {
      providerId: row.provider_id,
      provider: row.provider,
      encrypted: { ciphertext: row.api_key_ciphertext, iv: row.api_key_iv, tag: row.api_key_tag, keyVersion: row.key_version },
      chatModel: {
        model: row.chat_model,
        maxTokensParameter: row.max_tokens_parameter,
        supportsReasoningEffort: row.supports_reasoning_effort,
        supportsTemperature: row.supports_temperature,
        lowestReasoningEffort: row.lowest_reasoning_effort
      },
      embeddingModel: {
        model: row.embedding_model,
        dims: row.dims,
        queryInstruction: row.query_instruction,
        scoreThreshold: row.score_threshold,
        duplicateSimilarity: row.duplicate_similarity
      },
      updatedAt: row.updated_at
    };
  }

  /**
   * Keys the workspace stored, without the key material
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<IStoredKey[]>}
   */
  async findStored(workspaceId: string): Promise<IStoredKey[]> {
    const { rows } = await this.databaseService.query<IStoredKey>(
      `SELECT provider_id AS "providerId", key_hint AS "keyHint", chat_model_id AS "chatModelId", updated_at AS "updatedAt"
       FROM workspace_provider_keys
       WHERE workspace_id = $1`,
      [workspaceId]
    );

    return rows;
  }

  /**
   * Stores a key, replacing the key of the same provider
   *
   * @param {IProviderKeyBinding} binding
   * @param {IEncryptedProviderKey} encrypted
   * @param {string} keyHint
   * @param {number} chatModelId
   *
   * @returns {Promise<void>}
   */
  async save(binding: IProviderKeyBinding, encrypted: IEncryptedProviderKey, keyHint: string, chatModelId: number): Promise<void> {
    await this.databaseService.query(
      `INSERT INTO workspace_provider_keys
         (workspace_id, provider_id, chat_model_id, api_key_ciphertext, api_key_iv, api_key_tag, key_version, key_hint)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (workspace_id, provider_id) DO UPDATE
       SET chat_model_id = EXCLUDED.chat_model_id, api_key_ciphertext = EXCLUDED.api_key_ciphertext,
           api_key_iv = EXCLUDED.api_key_iv, api_key_tag = EXCLUDED.api_key_tag, key_version = EXCLUDED.key_version,
           key_hint = EXCLUDED.key_hint, updated_at = now()`,
      [
        binding.workspaceId,
        binding.providerId,
        chatModelId,
        encrypted.ciphertext,
        encrypted.iv,
        encrypted.tag,
        encrypted.keyVersion,
        keyHint
      ]
    );
  }

  /**
   * Changes the chat model of a stored key
   *
   * @param {IProviderKeyBinding} binding
   * @param {number} chatModelId
   *
   * @returns {Promise<boolean>} Whether the workspace had a key of the provider
   */
  async updateChatModel(binding: IProviderKeyBinding, chatModelId: number): Promise<boolean> {
    const { rowCount } = await this.databaseService.query(
      `UPDATE workspace_provider_keys SET chat_model_id = $3, updated_at = now() WHERE workspace_id = $1 AND provider_id = $2`,
      [binding.workspaceId, binding.providerId, chatModelId]
    );

    return rowCount === 1;
  }

  /**
   * Replaces the encryption of a key with the current master key. updated_at is kept: the key and the model
   * did not change, so the providers built from them stay valid
   *
   * @param {IProviderKeyBinding} binding
   * @param {IEncryptedProviderKey} encrypted
   *
   * @returns {Promise<void>}
   */
  async reencrypt(binding: IProviderKeyBinding, encrypted: IEncryptedProviderKey): Promise<void> {
    await this.databaseService.query(
      `UPDATE workspace_provider_keys
       SET api_key_ciphertext = $3, api_key_iv = $4, api_key_tag = $5, key_version = $6
       WHERE workspace_id = $1 AND provider_id = $2`,
      [binding.workspaceId, binding.providerId, encrypted.ciphertext, encrypted.iv, encrypted.tag, encrypted.keyVersion]
    );
  }

  /**
   * Deletes the key of a provider
   *
   * @param {IProviderKeyBinding} binding
   *
   * @returns {Promise<boolean>} Whether there was a key
   */
  async delete(binding: IProviderKeyBinding): Promise<boolean> {
    const { rowCount } = await this.databaseService.query(
      'DELETE FROM workspace_provider_keys WHERE workspace_id = $1 AND provider_id = $2',
      [binding.workspaceId, binding.providerId]
    );

    return rowCount === 1;
  }
}
