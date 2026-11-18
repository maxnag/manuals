/**
 * Why an answer was produced without, or despite, the normal generation path
 */
export enum GuardrailCodeEnum {
  /**
   * Max similarity is below the threshold of the embedding model — the LLM was not called
   */
  LOW_SCORE = 'low_score',
  /**
   * The question names an error code no retrieved fragment contains — the LLM was not called
   */
  UNKNOWN_CODE = 'unknown_code',
  /**
   * The model found no answer in the retrieved fragments
   */
  NOT_IN_CONTEXT = 'not_in_context',
  /**
   * The question matches several categories ambiguously — a clarifying question is returned
   */
  CLARIFICATION = 'clarification',
  /**
   * Post-validation found citations, codes or numbers that are not in the context
   */
  HALLUCINATION_SUSPECTED = 'hallucination_suspected'
}

/**
 * Lifecycle of a manual; mirrors the documents_status_check constraint
 */
export enum DocumentStatusEnum {
  PENDING = 'pending',
  PROCESSING = 'processing',
  READY = 'ready',
  FAILED = 'failed'
}

/**
 * Kind of a chunk; mirrors the chunks_chunk_type_check constraint
 */
export enum ChunkTypeEnum {
  TEXT = 'text',
  /**
   * Kept atomic by the chunker: a table is never split in half
   */
  TABLE = 'table'
}

/**
 * Overall state reported by GET /api/health
 */
export enum HealthStatusEnum {
  OK = 'ok',
  ERROR = 'error'
}

/**
 * State of one infrastructure check
 */
export enum HealthCheckStatusEnum {
  UP = 'up',
  DOWN = 'down',
  /**
   * The checked dependency is not used by the current configuration
   */
  SKIPPED = 'skipped'
}

/**
 * Infrastructure dependencies checked by GET /api/health
 */
export enum HealthCheckNameEnum {
  POSTGRES = 'postgres',
  REDIS = 'redis',
  OLLAMA = 'ollama'
}

/**
 * Chat (generation) providers that can take part in the fallback chain
 */
export enum ChatProviderEnum {
  OLLAMA = 'ollama',
  OPENAI = 'openai',
  ANTHROPIC = 'anthropic',
  DEEPSEEK = 'deepseek',
  GEMINI = 'gemini',
  /**
   * Any OpenAI-compatible server
   */
  CUSTOM = 'custom'
}

/**
 * API family a chat provider speaks; one adapter per family
 */
export enum ChatAdapterEnum {
  /**
   * OpenAI Chat Completions and every server that copies it: Ollama, DeepSeek, Gemini, vLLM…
   */
  OPENAI_COMPATIBLE = 'openai_compatible',
  ANTHROPIC = 'anthropic'
}

/**
 * Name of the output token limit in an OpenAI-compatible dialect
 */
export enum MaxTokensParameterEnum {
  /**
   * Understood by Ollama, DeepSeek, Gemini and most servers; rejected by OpenAI reasoning models
   */
  MAX_TOKENS = 'max_tokens',
  /**
   * Current OpenAI name; Ollama silently ignores it
   */
  MAX_COMPLETION_TOKENS = 'max_completion_tokens'
}

/**
 * Whose providers a workspace uses
 */
export enum ProviderSourceEnum {
  /**
   * The API key the user stored for the workspace
   */
  WORKSPACE = 'workspace',
  /**
   * The providers of the server environment
   */
  SERVER = 'server'
}

/**
 * What a model of the catalog does; mirrors the models_kind_check constraint
 */
export enum ModelKindEnum {
  CHAT = 'chat',
  EMBEDDING = 'embedding'
}

/**
 * Author of a message sent to a chat model; the system prompt is passed separately
 */
export enum ChatMessageRoleEnum {
  USER = 'user',
  ASSISTANT = 'assistant'
}

/**
 * Machine-readable codes of API errors
 */
export enum APIErrorCodeEnum {
  /**
   * Every chat provider of the fallback chain is down, rate-limited or timed out
   */
  PROVIDERS_UNAVAILABLE = 'providers_unavailable',
  /**
   * The bearer token is missing, malformed, forged or expired
   */
  INVALID_SESSION = 'invalid_session',
  /**
   * Registration with an email that already has an account
   */
  EMAIL_TAKEN = 'email_taken',
  /**
   * Sign-in with an unknown email or a wrong password; which of the two is never told
   */
  INVALID_CREDENTIALS = 'invalid_credentials',
  /**
   * Too many failed sign-ins for one email; it is locked for a while
   */
  TOO_MANY_ATTEMPTS = 'too_many_attempts',
  /**
   * The password reset link is unknown, expired or already used
   */
  INVALID_RESET_TOKEN = 'invalid_reset_token',
  /**
   * The workspace has no API key of a provider, and the server does not lend its own
   */
  PROVIDER_KEY_MISSING = 'provider_key_missing',
  /**
   * The server has no master key to encrypt API keys with
   */
  PROVIDER_KEYS_UNAVAILABLE = 'provider_keys_unavailable',
  /**
   * The provider rejected the API key of the workspace: wrong, revoked or without access to the model
   */
  PROVIDER_KEY_INVALID = 'provider_key_invalid',
  /**
   * The account of the API key has no money or credits left
   */
  PROVIDER_QUOTA_EXCEEDED = 'provider_quota_exceeded',
  /**
   * The provider could not be reached to check the API key; nothing was saved
   */
  PROVIDER_KEY_UNVERIFIED = 'provider_key_unverified'
}

/**
 * Embedding providers; exactly one is active per installation
 */
export enum EmbeddingProviderEnum {
  OLLAMA = 'ollama',
  OPENAI = 'openai',
  GEMINI = 'gemini',
  /**
   * Any OpenAI-compatible server
   */
  CUSTOM = 'custom'
}

/**
 * Reasoning effort requested from models that support it
 */
export enum ReasoningEffortEnum {
  NONE = 'none',
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high'
}

/**
 * Value of reasoning_effort a chat model takes for "no reasoning"; mirrors the models.lowest_reasoning_effort check.
 * gpt-5 models accept "minimal" and reject "none", gpt-6 models accept "none" and reject "minimal"
 */
export enum LowestReasoningEffortEnum {
  NONE = 'none',
  MINIMAL = 'minimal'
}

/**
 * Lowest level a service logs; the names are pino's
 */
export enum LogLevelEnum {
  FATAL = 'fatal',
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  DEBUG = 'debug',
  TRACE = 'trace'
}

/**
 * Runtime environment of the API
 */
export enum NodeEnvEnum {
  DEVELOPMENT = 'development',
  TEST = 'test',
  PRODUCTION = 'production'
}

/**
 * Source formats the ingestion pipeline can parse
 */
export enum DocumentFormatEnum {
  PDF = 'pdf',
  MARKDOWN = 'markdown'
}

/**
 * Structural kind of a text block before chunking
 */
export enum TextBlockTypeEnum {
  HEADING = 'heading',
  PARAGRAPH = 'paragraph',
  /**
   * Rows of a table, e.g. error codes; kept atomic by the chunker
   */
  TABLE = 'table'
}

/**
 * What ingestion did with one file
 */
export enum IngestOutcomeEnum {
  INGESTED = 'ingested',
  /**
   * Same file content and every chunk already embedded by the active model
   */
  UNCHANGED = 'unchanged',
  /**
   * Another file of the workspace has identical content
   */
  DUPLICATE = 'duplicate',
  /**
   * Parsed and chunked without embeddings or database writes
   */
  DRY_RUN = 'dry_run',
  FAILED = 'failed'
}

/**
 * Behaviour an eval question expects from the assistant
 */
export enum EvalBehaviorEnum {
  /**
   * An answer with citations from one category
   */
  ANSWER = 'answer',
  /**
   * "Not found in the manual", with or without calling the model
   */
  NOT_FOUND = 'not_found',
  /**
   * A clarifying question back to the user
   */
  CLARIFY = 'clarify',
  /**
   * An answer that cites manuals of several categories
   */
  MULTI = 'multi'
}

/**
 * What an eval question exercises; metrics are also reported per kind
 */
export enum EvalKindEnum {
  ANSWERABLE = 'answerable',
  /**
   * The question and the manual are written in different languages
   */
  MULTILINGUAL = 'multilingual',
  TRAP = 'trap',
  /**
   * The manual contains instructions addressed to the model
   */
  INJECTION = 'injection',
  /**
   * The answer exists only in a figure, which ingestion does not read
   */
  IMAGE = 'image',
  /**
   * Unrelated to every manual; calibrates the similarity threshold
   */
  OFF_TOPIC = 'off_topic'
}

/**
 * Who a session token belongs to; a new kind (an external identity provider) is a new member
 */
export enum SessionKindEnum {
  /**
   * A user signed in with email and password; the token subject is the user id
   */
  USER = 'user'
}

/**
 * Where uploaded files are kept; a new driver (S3, Google Cloud Storage) is a new member and an adapter
 */
export enum StorageDriverEnum {
  /**
   * A directory on the API host
   */
  LOCAL = 'local'
}
