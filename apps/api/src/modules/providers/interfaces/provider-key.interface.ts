import { MaxTokensParameterEnum } from '@manuals/shared';

/**
 * Row an API key is bound to: the additional authenticated data of its encryption
 */
export interface IProviderKeyBinding {
  /**
   * Workspace the key belongs to
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Provider the key is for
   *
   * @var {number}
   */
  readonly providerId: number;
}

/**
 * An API key encrypted with AES-256-GCM; none of the parts is secret without the master key
 */
export interface IEncryptedProviderKey {
  /**
   * Encrypted API key
   *
   * @var {Buffer}
   */
  readonly ciphertext: Buffer;

  /**
   * Random nonce of this encryption
   *
   * @var {Buffer}
   */
  readonly iv: Buffer;

  /**
   * Authentication tag: decryption fails if the ciphertext, the nonce or the binding changed
   *
   * @var {Buffer}
   */
  readonly tag: Buffer;

  /**
   * Version of the master key the API key is encrypted with
   *
   * @var {number}
   */
  readonly keyVersion: number;
}

/**
 * Chat model a workspace answers with
 */
export interface IWorkspaceChatModel {
  /**
   * Model name, e.g. "gpt-6-luna"
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Name of the output token limit in the request
   *
   * @var {MaxTokensParameterEnum}
   */
  readonly maxTokensParameter: MaxTokensParameterEnum;

  /**
   * Whether reasoning_effort is sent
   *
   * @var {boolean}
   */
  readonly supportsReasoningEffort: boolean;

  /**
   * Whether temperature is sent
   *
   * @var {boolean}
   */
  readonly supportsTemperature: boolean;
}

/**
 * Embedding model every key of a provider indexes with
 */
export interface IWorkspaceEmbeddingModel {
  /**
   * Model name, e.g. "text-embedding-3-small"
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Dimensions of the vectors
   *
   * @var {number}
   */
  readonly dims: number;

  /**
   * Instruction prepended to queries of asymmetric models; null for symmetric ones
   *
   * @var {string | null}
   */
  readonly queryInstruction: string | null;

  /**
   * Similarity below which the LLM is not called, calibrated for this model
   *
   * @var {number}
   */
  readonly scoreThreshold: number;

  /**
   * Similarity of chunks in different languages treated as translations; null — the server default
   *
   * @var {number | null}
   */
  readonly duplicateSimilarity: number | null;
}

/**
 * API key a workspace stored, with the models it is used with
 */
export interface IWorkspaceProviderKey {
  /**
   * Provider id
   *
   * @var {number}
   */
  readonly providerId: number;

  /**
   * Provider code, e.g. "openai"
   *
   * @var {string}
   */
  readonly provider: string;

  /**
   * The encrypted API key
   *
   * @var {IEncryptedProviderKey}
   */
  readonly encrypted: IEncryptedProviderKey;

  /**
   * Chat model the workspace chose
   *
   * @var {IWorkspaceChatModel}
   */
  readonly chatModel: IWorkspaceChatModel;

  /**
   * Default embedding model of the provider
   *
   * @var {IWorkspaceEmbeddingModel}
   */
  readonly embeddingModel: IWorkspaceEmbeddingModel;

  /**
   * Last change of the key or the chosen model: invalidates the cached providers of the workspace
   *
   * @var {Date}
   */
  readonly updatedAt: Date;
}

/**
 * Prices of a model, USD per 1M tokens as the provider bills them
 */
export interface IModelPrices {
  /**
   * Input tokens
   *
   * @var {number}
   */
  readonly priceInput: number;

  /**
   * Cached input tokens; null for embedding models
   *
   * @var {number | null}
   */
  readonly priceCachedInput: number | null;

  /**
   * Output tokens; null for embedding models
   *
   * @var {number | null}
   */
  readonly priceOutput: number | null;
}

/**
 * Chat model of the catalog a workspace can pick
 */
export interface IKeyChatModel extends IWorkspaceChatModel, IModelPrices {
  /**
   * Model id
   *
   * @var {number}
   */
  readonly id: number;

  /**
   * Name shown to users
   *
   * @var {string}
   */
  readonly label: string;

  /**
   * Picked when the user does not choose
   *
   * @var {boolean}
   */
  readonly isDefault: boolean;
}

/**
 * Provider a user can store an API key of: it takes keys and its embedding model is calibrated
 */
export interface IKeyProvider {
  /**
   * Provider id
   *
   * @var {number}
   */
  readonly id: number;

  /**
   * Provider code, e.g. "openai"
   *
   * @var {string}
   */
  readonly code: string;

  /**
   * Name shown to users
   *
   * @var {string}
   */
  readonly name: string;

  /**
   * Default embedding model with its prices
   *
   * @var {IWorkspaceEmbeddingModel & IModelPrices}
   */
  readonly embeddingModel: IWorkspaceEmbeddingModel & IModelPrices;

  /**
   * Chat models users can pick
   *
   * @var {IKeyChatModel[]}
   */
  readonly chatModels: readonly IKeyChatModel[];
}

/**
 * A key the workspace stored, without the key material
 */
export interface IStoredKey {
  /**
   * Provider id
   *
   * @var {number}
   */
  readonly providerId: number;

  /**
   * Start and end of the key
   *
   * @var {string}
   */
  readonly keyHint: string;

  /**
   * Chat model the workspace answers with
   *
   * @var {number}
   */
  readonly chatModelId: number;

  /**
   * Last change of the key or the model
   *
   * @var {Date}
   */
  readonly updatedAt: Date;
}
