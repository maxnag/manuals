import { IRankedChunk } from '../../search/interfaces/search.interface';

/**
 * A question to answer
 */
export interface IChatQuery {
  /**
   * Workspace whose manuals are searched
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Question in any language
   *
   * @var {string}
   */
  readonly question: string;

  /**
   * Restricts the answer to the manuals that have every one of these categories; empty searches every manual
   *
   * @var {string[]}
   */
  readonly categories?: readonly string[];
}

/**
 * Model answer with fragment numbers replaced by readable citations
 */
export interface IRenderedAnswer {
  /**
   * Answer text with [file, p. N] / [file, section] citations
   *
   * @var {string}
   */
  readonly text: string;

  /**
   * Fragments the answer cites, in order of first citation
   *
   * @var {IRankedChunk[]}
   */
  readonly cited: readonly IRankedChunk[];

  /**
   * Cited numbers that are not in the context
   *
   * @var {number[]}
   */
  readonly invalid: readonly number[];
}
