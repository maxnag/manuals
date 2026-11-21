import { ChunkTypeEnum } from '@manuals/shared';

import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';

/**
 * What to search for
 */
export interface ISearchRequest {
  /**
   * Workspace whose documents are searched; never optional — this is the data isolation boundary
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * The question and, optionally, its translations; every query is embedded and searched, the rankings are fused
   *
   * @var {string[]}
   */
  readonly queries: readonly string[];

  /**
   * Restricts the search to the documents that have all of these categories, compared case-insensitively
   *
   * @var {string[]}
   */
  readonly categories?: readonly string[];

  /**
   * ISO 639-1 language of the question: among translations of one passage, the one in this language is kept
   *
   * @var {string}
   */
  readonly preferredLanguage?: string;

  /**
   * Chunks to return; TOP_K of the configuration when omitted
   *
   * @var {number}
   */
  readonly topK?: number;

  /**
   * Providers of the workspace, their embedding model searches
   *
   * @var {IWorkspaceProviders}
   */
  readonly providers: IWorkspaceProviders;
}

/**
 * Parameters of one nearest-neighbour query
 */
export interface IVectorSearchQuery {
  /**
   * Workspace whose documents are searched
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Embedding model id; written into the SQL as a literal so the planner can match the partial HNSW index
   *
   * @var {number}
   */
  readonly modelId: number;

  /**
   * Dimensions of the model; part of the indexed expression embedding::vector(dims)
   *
   * @var {number}
   */
  readonly dims: number;

  /**
   * Query vector
   *
   * @var {number[]}
   */
  readonly vector: readonly number[];

  /**
   * Restricts the search to the documents that have all of these categories, compared case-insensitively; empty
   * searches every document of the workspace
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * Nearest chunks to return
   *
   * @var {number}
   */
  readonly limit: number;
}

/**
 * A chunk found by the search, with its document attributes
 */
export interface IRetrievedChunk {
  /**
   * Chunk id
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * Document id
   *
   * @var {string}
   */
  readonly documentId: string;

  /**
   * File name of the manual
   *
   * @var {string}
   */
  readonly sourceFile: string;

  /**
   * Title of the manual
   *
   * @var {string | null}
   */
  readonly title: string | null;

  /**
   * Categories of the manual in the order the user gave them
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * Kind of product the manual is for; null when it was not named
   *
   * @var {string | null}
   */
  readonly appliance: string | null;

  /**
   * Chunk text
   *
   * @var {string}
   */
  readonly content: string;

  /**
   * ISO 639-1 language of the chunk
   *
   * @var {string | null}
   */
  readonly language: string | null;

  /**
   * First PDF page; null for formats without pages
   *
   * @var {number | null}
   */
  readonly pageFrom: number | null;

  /**
   * Last PDF page; null for formats without pages
   *
   * @var {number | null}
   */
  readonly pageTo: number | null;

  /**
   * Section path
   *
   * @var {string | null}
   */
  readonly section: string | null;

  /**
   * Text or atomic table
   *
   * @var {ChunkTypeEnum}
   */
  readonly chunkType: ChunkTypeEnum;

  /**
   * Cosine similarity to the query (1 − cosine distance); after fusion, the best over all queries
   *
   * @var {number}
   */
  readonly score: number;
}

/**
 * A retrieved chunk with its vector, needed to recognise translations of the same passage
 */
export interface ICandidateChunk extends IRetrievedChunk {
  /**
   * Chunk vector of the active model
   *
   * @var {number[]}
   */
  readonly embedding: readonly number[];
}

/**
 * A candidate after Reciprocal Rank Fusion of all query rankings
 */
export interface IFusedChunk extends ICandidateChunk {
  /**
   * Σ 1 / (k + rank) over the rankings the chunk appears in
   *
   * @var {number}
   */
  readonly rrfScore: number;
}

/**
 * A chunk of the final top-k: one per passage, translations of it collapsed
 */
export interface IRankedChunk extends IRetrievedChunk {
  /**
   * Fusion score of the best member of its translation group; the order of the top-k
   *
   * @var {number}
   */
  readonly rrfScore: number;

  /**
   * Ids of the translations of this passage that were dropped in its favour
   *
   * @var {string[]}
   */
  readonly duplicateIds: readonly string[];
}

/**
 * Search result
 */
export interface ISearchResult {
  /**
   * Final top-k, best first
   *
   * @var {IRankedChunk[]}
   */
  readonly chunks: readonly IRankedChunk[];

  /**
   * Best cosine similarity among all candidates of all queries; null when nothing was found.
   * The similarity threshold is checked against it
   *
   * @var {number | null}
   */
  readonly maxScore: number | null;

  /**
   * Distinct candidates before deduplication and the top-k cut
   *
   * @var {number}
   */
  readonly candidateCount: number;
}
