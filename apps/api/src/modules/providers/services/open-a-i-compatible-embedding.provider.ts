import OpenAI, { APIError } from 'openai';
import { CreateEmbeddingResponse } from 'openai/resources/embeddings';

import { EMBEDDING_MAX_RETRIES, EMBEDDING_REQUEST_TIMEOUT_MS } from '../../../constants';
import { toKeyRejection } from '../helpers/provider-error.helper';
import { IEmbeddingEndpoint } from '../interfaces/embedding-endpoint.interface';
import { IEmbeddingProvider } from '../interfaces/embedding-provider.interface';

/**
 * Embeddings through any OpenAI-compatible API: Ollama, OpenAI, Gemini, vLLM, LM Studio…
 */
export class OpenAICompatibleEmbeddingProvider implements IEmbeddingProvider {
  /**
   * Provider name
   *
   * @var {string}
   */
  readonly provider: string;

  /**
   * Model name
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
   * API client
   *
   * @var {OpenAI}
   */
  private readonly client: OpenAI;

  /**
   * @param {IEmbeddingEndpoint} endpoint
   */
  constructor(private readonly endpoint: IEmbeddingEndpoint) {
    this.provider = endpoint.provider;
    this.model = endpoint.model;
    this.dims = endpoint.dims;
    this.client = new OpenAI({
      baseURL: endpoint.baseURL,
      apiKey: endpoint.apiKey,
      maxRetries: EMBEDDING_MAX_RETRIES,
      timeout: EMBEDDING_REQUEST_TIMEOUT_MS
    });
  }

  /**
   * Embeds documents in batches of `batchSize`, preserving order
   *
   * @param {string[]} texts
   *
   * @throws {Error} If the API fails after retries or returns vectors of other dimensions
   *
   * @returns {Promise<number[][]>}
   */
  async embedDocuments(texts: readonly string[]): Promise<number[][]> {
    const vectors: number[][] = [];

    for (let start = 0; start < texts.length; start += this.endpoint.batchSize) {
      vectors.push(...(await this.embed(texts.slice(start, start + this.endpoint.batchSize))));
    }

    return vectors;
  }

  /**
   * Embeds a query; asymmetric models get "Instruct: <instruction>\nQuery: <text>"
   *
   * @param {string} text
   *
   * @throws {Error} If the API fails after retries or returns a vector of other dimensions
   *
   * @returns {Promise<number[]>}
   */
  async embedQuery(text: string): Promise<number[]> {
    const input = this.endpoint.queryInstruction ? `Instruct: ${this.endpoint.queryInstruction}\nQuery: ${text}` : text;
    const [vector] = await this.embed([input]);

    if (vector === undefined) {
      throw new Error(`${this.provider}/${this.model} returned no embedding for the query`);
    }

    return vector;
  }

  /**
   * One embeddings request
   *
   * @param {string[]} input
   *
   * @throws {ProviderKeyRejectedError} If the provider refuses the API key or its account has no money left
   * @throws {Error} If the request fails or the response does not match the request
   *
   * @returns {Promise<number[][]>}
   */
  private async embed(input: readonly string[]): Promise<number[][]> {
    let response: CreateEmbeddingResponse;

    try {
      response = await this.client.embeddings.create({
        model: this.model,
        input: [...input],
        dimensions: this.dims,
        encoding_format: 'float'
      });
    } catch (error) {
      throw (error instanceof APIError ? toKeyRejection(this.provider, this.model, error.status, error.code) : null) ?? error;
    }

    const vectors = [...response.data].sort((a, b) => a.index - b.index).map(item => item.embedding);

    if (vectors.length !== input.length) {
      throw new Error(`${this.provider}/${this.model} returned ${vectors.length} embeddings for ${input.length} inputs`);
    }

    const wrong = vectors.find(vector => vector.length !== this.dims);

    if (wrong !== undefined) {
      throw new Error(`${this.provider}/${this.model} returned ${wrong.length} dimensions, EMBEDDING_DIMS is ${this.dims}`);
    }

    return vectors;
  }
}
