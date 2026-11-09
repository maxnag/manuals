/**
 * Connection and model settings of an OpenAI-compatible embeddings endpoint
 */
export interface IEmbeddingEndpoint {
  /**
   * Provider name, e.g. "ollama"
   *
   * @var {string}
   */
  readonly provider: string;

  /**
   * Base URL of the OpenAI-compatible API, e.g. "http://localhost:11434/v1"
   *
   * @var {string}
   */
  readonly baseURL: string;

  /**
   * API key; local servers accept any non-empty value
   *
   * @var {string}
   */
  readonly apiKey: string;

  /**
   * Model name
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Requested dimensions; Matryoshka models truncate to it on the server
   *
   * @var {number}
   */
  readonly dims: number;

  /**
   * Instruction prepended to queries of asymmetric models; undefined for symmetric ones
   *
   * @var {string}
   */
  readonly queryInstruction?: string;

  /**
   * Texts per request
   *
   * @var {number}
   */
  readonly batchSize: number;
}
