import { GuardrailCodeEnum } from '../enums';

/**
 * Body of POST /api/chat
 */
export interface IChatRequest {
  /**
   * Question in any language; the answer comes back in the same language
   *
   * @var {string}
   */
  readonly question: string;

  /**
   * Restricts retrieval to the manuals that have every one of these categories
   * (up to DOCUMENT_CATEGORIES_MAX, compared case-insensitively);
   * when omitted or empty, all manuals of the workspace are searched
   *
   * @var {string[]}
   */
  readonly categories?: readonly string[];
}

/**
 * A manual fragment an answer is based on
 */
export interface ISource {
  /**
   * Id of the manual; GET /api/documents/{document_id}/file returns its original file
   *
   * @var {string}
   */
  readonly document_id: string;

  /**
   * File name of the manual
   *
   * @var {string}
   */
  readonly source_file: string;

  /**
   * PDF page; null for formats without pages (Markdown)
   *
   * @var {number | null}
   */
  readonly page: number | null;

  /**
   * Nearest heading; the citation unit for formats without pages
   *
   * @var {string | null}
   */
  readonly section: string | null;

  /**
   * Categories of the manual, e.g. ["oven", "kitchen"], in the order the user gave them
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * Kind of product the manual is for, e.g. "oven"; null when it was not recognized
   *
   * @var {string | null}
   */
  readonly appliance: string | null;

  /**
   * ISO 639-1 language code of the fragment
   *
   * @var {string | null}
   */
  readonly language: string | null;

  /**
   * Cosine similarity to the question: 1 − cosine distance
   *
   * @var {number}
   */
  readonly score: number;
}

/**
 * A retrieved chunk passed to the model as context
 */
export interface IUsedChunk extends ISource {
  /**
   * Chunk id
   *
   * @var {string}
   */
  readonly chunk_id: string;

  /**
   * Chunk text exactly as the model saw it
   *
   * @var {string}
   */
  readonly content: string;
}

/**
 * Response of POST /api/chat
 */
export interface IChatResponse {
  /**
   * Answer with citations, or "not found" in the language of the question
   *
   * @var {string}
   */
  readonly answer: string;

  /**
   * ISO 639-1 language code of the question, which the answer is written in; null when the question is too short to tell
   *
   * @var {string | null}
   */
  readonly answer_language: string | null;

  /**
   * Fragments cited in the answer
   *
   * @var {ISource[]}
   */
  readonly sources: readonly ISource[];

  /**
   * Full context passed to the model
   *
   * @var {IUsedChunk[]}
   */
  readonly used_chunks: readonly IUsedChunk[];

  /**
   * Chat provider that produced the answer; null when the model was not called
   *
   * @var {string | null}
   */
  readonly provider: string | null;

  /**
   * Translations of the question used for cross-lingual retrieval
   *
   * @var {string[]}
   */
  readonly translated_queries?: readonly string[];

  /**
   * Set when a guardrail shaped the answer
   *
   * @var {GuardrailCodeEnum}
   */
  readonly guardrail?: GuardrailCodeEnum;
}
