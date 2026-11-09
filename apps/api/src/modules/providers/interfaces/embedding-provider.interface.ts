/**
 * An embedding model behind any API. Asymmetric models (qwen3-embedding) embed queries with an instruction and
 * documents as they are, which is why the two calls are separate
 */
export interface IEmbeddingProvider {
  /**
   * Provider name as stored in embedding_models.provider, e.g. "ollama"
   *
   * @var {string}
   */
  readonly provider: string;

  /**
   * Model name, e.g. "qwen3-embedding:8b"
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Dimensions of every returned vector
   *
   * @var {number}
   */
  readonly dims: number;

  /**
   * Embeds documents (chunks), in batches, preserving order
   *
   * @param {string[]} texts
   *
   * @returns {Promise<number[][]>}
   */
  embedDocuments(texts: readonly string[]): Promise<number[][]>;

  /**
   * Embeds one search query, with the model's query instruction when it has one
   *
   * @param {string} text
   *
   * @returns {Promise<number[]>}
   */
  embedQuery(text: string): Promise<number[]>;
}
