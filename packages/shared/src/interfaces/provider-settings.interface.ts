/**
 * Chat model a user can pick, with its prices
 */
export interface ICatalogChatModel {
  /**
   * Id to send as chat_model_id
   *
   * @var {number}
   */
  readonly id: number;

  /**
   * Model name at the provider, e.g. "gpt-6-luna"
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Name shown to users
   *
   * @var {string}
   */
  readonly label: string;

  /**
   * Selected when the user does not pick one
   *
   * @var {boolean}
   */
  readonly is_default: boolean;

  /**
   * USD per 1M input tokens
   *
   * @var {number}
   */
  readonly price_input: number;

  /**
   * USD per 1M cached input tokens
   *
   * @var {number}
   */
  readonly price_cached_input: number;

  /**
   * USD per 1M output tokens
   *
   * @var {number}
   */
  readonly price_output: number;
}

/**
 * Embedding model every key of a provider indexes manuals with
 */
export interface ICatalogEmbeddingModel {
  /**
   * Model name at the provider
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
   * USD per 1M input tokens
   *
   * @var {number}
   */
  readonly price_input: number;
}

/**
 * API key the workspace stored for a provider; the key itself is never returned
 */
export interface IStoredProviderKey {
  /**
   * Start and end of the key, e.g. "sk-…a1b2"
   *
   * @var {string}
   */
  readonly hint: string;

  /**
   * Chat model the workspace answers with
   *
   * @var {number}
   */
  readonly chat_model_id: number;

  /**
   * When the key or the chat model last changed, ISO 8601
   *
   * @var {string}
   */
  readonly updated_at: string;
}

/**
 * A provider a user can store an API key of
 */
export interface IProviderSettings {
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
   * The workspace key; null when none is stored
   *
   * @var {IStoredProviderKey | null}
   */
  readonly key: IStoredProviderKey | null;

  /**
   * Embedding model of the provider
   *
   * @var {ICatalogEmbeddingModel}
   */
  readonly embedding_model: ICatalogEmbeddingModel;

  /**
   * Chat models to pick from
   *
   * @var {ICatalogChatModel[]}
   */
  readonly chat_models: readonly ICatalogChatModel[];
}

/**
 * Response of GET /api/settings/providers
 */
export interface IProviderSettingsResponse {
  /**
   * Providers that take user API keys
   *
   * @var {IProviderSettings[]}
   */
  readonly providers: readonly IProviderSettings[];

  /**
   * Whether the server lends its own providers to workspaces without a key; when false, a key is required
   * to upload manuals and ask questions
   *
   * @var {boolean}
   */
  readonly server_fallback: boolean;
}

/**
 * Body of PUT /api/settings/providers/:provider
 */
export interface IProviderKeyUpdate {
  /**
   * New API key; omitted to change only the chat model of the stored key
   *
   * @var {string}
   */
  readonly api_key?: string;

  /**
   * Chat model to answer with; one of the provider's chat_models
   *
   * @var {number}
   */
  readonly chat_model_id: number;
}
