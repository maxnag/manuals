import { ChunkTypeEnum } from '@manuals/shared';

/**
 * Size limits of the chunker, in tokens
 */
export interface IChunkingOptions {
  /**
   * Hard upper bound of a chunk
   *
   * @var {number}
   */
  readonly maxTokens: number;

  /**
   * Trailing sentences repeated at the start of the next chunk of the same section and language
   *
   * @var {number}
   */
  readonly overlapTokens: number;

  /**
   * A chunk at least this large is closed at a section boundary; a smaller one absorbs the next section
   *
   * @var {number}
   */
  readonly sectionMinTokens: number;

  /**
   * A smaller chunk is merged with its neighbour of the same top-level section and language, if the result fits
   *
   * @var {number}
   */
  readonly minTokens: number;
}

/**
 * A chunk produced by the chunker, before embedding
 */
export interface IChunkDraft {
  /**
   * 0-based position in the document
   *
   * @var {number}
   */
  readonly index: number;

  /**
   * Chunk text
   *
   * @var {string}
   */
  readonly content: string;

  /**
   * ISO 639-1 language; a chunk never mixes languages
   *
   * @var {string | null}
   */
  readonly language: string | null;

  /**
   * Section path; several sections are joined with " | " when small sections were merged
   *
   * @var {string | null}
   */
  readonly section: string | null;

  /**
   * First page covered; null for formats without pages
   *
   * @var {number | null}
   */
  readonly pageFrom: number | null;

  /**
   * Last page covered; null for formats without pages
   *
   * @var {number | null}
   */
  readonly pageTo: number | null;

  /**
   * TABLE when the chunk holds a table (or a part of one)
   *
   * @var {ChunkTypeEnum}
   */
  readonly type: ChunkTypeEnum;

  /**
   * Token count of the content
   *
   * @var {number}
   */
  readonly tokenCount: number;
}
