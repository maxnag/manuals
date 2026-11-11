/**
 * Retrieval settings calibrated for one embedding model, stored with the model in the catalog
 */
export interface IEmbeddingCalibration {
  /**
   * Similarity below which the LLM is not called; null — the model is not calibrated yet
   *
   * @var {number | null}
   */
  readonly scoreThreshold: number | null;

  /**
   * Similarity above which chunks in different languages are translations; null — the default of the search
   *
   * @var {number | null}
   */
  readonly duplicateSimilarity: number | null;
}
