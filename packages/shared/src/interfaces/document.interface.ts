import { DocumentStatusEnum } from '../enums';

/**
 * An uploaded or ingested manual: response of POST /api/documents and GET /api/documents/:id
 */
export interface IDocument {
  /**
   * Document id; stays the same when the CLI ingests a new version of the file
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * File name of the manual, the citation source
   *
   * @var {string}
   */
  readonly source_file: string;

  /**
   * Title of the manual
   *
   * @var {string | null}
   */
  readonly title: string | null;

  /**
   * Categories of the manual, e.g. ["oven", "kitchen"], in the order the user gave them; they only filter questions
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * Kind of product the manual is for, e.g. "oven", recognized when the manual is processed; null until then,
   * or when the text does not tell
   *
   * @var {string | null}
   */
  readonly appliance: string | null;

  /**
   * ISO 639-1 languages found in the manual; empty until processed
   *
   * @var {string[]}
   */
  readonly languages: readonly string[];

  /**
   * Processing state; only ready documents are searched
   *
   * @var {DocumentStatusEnum}
   */
  readonly status: DocumentStatusEnum;

  /**
   * Why processing failed
   *
   * @var {string | null}
   */
  readonly error: string | null;

  /**
   * Pages of a PDF; null until processed and for formats without pages
   *
   * @var {number | null}
   */
  readonly page_count: number | null;

  /**
   * Indexed chunks; 0 until processed
   *
   * @var {number}
   */
  readonly chunk_count: number;

  /**
   * ISO 8601 time of the first upload
   *
   * @var {string}
   */
  readonly created_at: string;

  /**
   * ISO 8601 time of the last change
   *
   * @var {string}
   */
  readonly updated_at: string;
}

/**
 * Form fields of POST /api/documents, sent with the file as multipart/form-data
 */
export interface IDocumentUpload {
  /**
   * Categories, e.g. ["oven", "kitchen"], 1 to DOCUMENT_CATEGORIES_MAX, without commas; compared case-insensitively
   * with the categories the workspace has. In multipart/form-data, the field is repeated for each
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * Title of the manual; taken from the PDF metadata or the file name when omitted
   *
   * @var {string}
   */
  readonly title?: string;

  /**
   * Comma-separated ISO 639-1 languages to keep from a multilingual manual, e.g. "en,uk"; all when omitted
   *
   * @var {string}
   */
  readonly languages?: string;
}

/**
 * Body of PATCH /api/documents/:id: what can be changed without indexing the manual again
 */
export interface IDocumentUpdate {
  /**
   * The new categories, replacing all of them, in the order they are shown in: 1 to DOCUMENT_CATEGORIES_MAX, without
   * commas; compared case-insensitively with the categories the workspace has
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];
}
