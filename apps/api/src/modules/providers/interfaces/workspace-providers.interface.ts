import { ProviderSourceEnum } from '@manuals/shared';

import { IChatProvider } from './chat-provider.interface';
import { IEmbeddingProvider } from './embedding-provider.interface';

/**
 * Providers a workspace pays with, and the retrieval settings of its embedding model. Resolved once per operation
 * by the entry point (chat, MCP, eval, ingestion) and passed down, so every step of the operation uses the same key
 */
export interface IWorkspaceProviders {
  /**
   * Whose providers these are
   *
   * @var {ProviderSourceEnum}
   */
  readonly source: ProviderSourceEnum;

  /**
   * Embedding model of the documents and the queries
   *
   * @var {IEmbeddingProvider}
   */
  readonly embedding: IEmbeddingProvider;

  /**
   * Chat providers, tried in order
   *
   * @var {IChatProvider[]}
   */
  readonly chat: readonly IChatProvider[];

  /**
   * Similarity below which the LLM is not called; belongs to the embedding model. Null — the model is not calibrated:
   * it can be searched (that is how it is calibrated), but not answered from
   *
   * @var {number | null}
   */
  readonly scoreThreshold: number | null;

  /**
   * Chunks in different languages at least this similar are translations of one passage; belongs to the embedding model
   *
   * @var {number}
   */
  readonly duplicateSimilarity: number;
}
