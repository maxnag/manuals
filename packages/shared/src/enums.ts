/**
 * Why an answer was produced without, or despite, the normal generation path
 */
export enum GuardrailCodeEnum {
  /**
   * Max similarity is below the threshold of the embedding model — the LLM was not called
   */
  LOW_SCORE = 'low_score',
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
