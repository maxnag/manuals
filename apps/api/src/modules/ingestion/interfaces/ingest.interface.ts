import { IngestOutcomeEnum } from '@manuals/shared';

import { IChunkDraft } from './chunk.interface';

/**
 * One file to ingest
 */
export interface IIngestRequest {
  /**
   * File name as stored in documents.source_file; its extension selects the parser
   *
   * @var {string}
   */
  readonly sourceFile: string;

  /**
   * File content. The caller reads it — from the disk, from the storage of uploads — so the pipeline does not know
   * where files live
   *
   * @var {Buffer}
   */
  readonly content: Buffer;

  /**
   * Workspace the document belongs to
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Categories in the order the user gave them; override the ones declared in the document
   *
   * @var {string[]}
   */
  readonly categories?: readonly string[];

  /**
   * Title; overrides the one found in the document
   *
   * @var {string}
   */
  readonly title?: string;

  /**
   * ISO 639-1 languages to keep; blocks in other languages are skipped
   *
   * @var {string[]}
   */
  readonly languages?: readonly string[];

  /**
   * Parse and chunk only: no embeddings, no database writes
   *
   * @var {boolean}
   */
  readonly dryRun?: boolean;

  /**
   * Re-embed every chunk even if the file and its embeddings did not change
   *
   * @var {boolean}
   */
  readonly force?: boolean;
}

/**
 * Min / average / max of a value
 */
export interface IIngestStats {
  /**
   * Smallest value
   *
   * @var {number}
   */
  readonly min: number;

  /**
   * Rounded mean
   *
   * @var {number}
   */
  readonly avg: number;

  /**
   * Largest value
   *
   * @var {number}
   */
  readonly max: number;
}

/**
 * What ingestion did with one file
 */
export interface IIngestReport {
  /**
   * File name as stored in documents.source_file
   *
   * @var {string}
   */
  readonly sourceFile: string;

  /**
   * Outcome
   *
   * @var {IngestOutcomeEnum}
   */
  readonly outcome: IngestOutcomeEnum;

  /**
   * Number of chunks
   *
   * @var {number}
   */
  readonly chunks: number;

  /**
   * Number of chunks that hold a table
   *
   * @var {number}
   */
  readonly tableChunks: number;

  /**
   * Token statistics of the chunks
   *
   * @var {IIngestStats}
   */
  readonly tokens: IIngestStats;

  /**
   * Languages of the chunks
   *
   * @var {string[]}
   */
  readonly languages: readonly string[];

  /**
   * Chunks embedded now
   *
   * @var {number}
   */
  readonly embedded: number;

  /**
   * Chunks whose embedding was reused from the previous version of the document
   *
   * @var {number}
   */
  readonly reused: number;

  /**
   * Wall time in milliseconds
   *
   * @var {number}
   */
  readonly durationMs: number;

  /**
   * Explanation for DUPLICATE, UNCHANGED or FAILED
   *
   * @var {string}
   */
  readonly note?: string;

  /**
   * The chunks, for previews in dry runs
   *
   * @var {IChunkDraft[]}
   */
  readonly drafts?: readonly IChunkDraft[];
}
