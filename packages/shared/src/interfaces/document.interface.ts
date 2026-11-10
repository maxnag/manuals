import { DocumentStatusEnum } from '../enums';

/**
 * An uploaded or ingested manual: response of POST /api/documents and GET /api/documents/:id
 */
export interface IDocument {
  /**
   * Document id; stays the same when a new version of the file replaces the old one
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
   * Free-form category, e.g. "oven"
   *
   * @var {string}
   */
  readonly category: string;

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
   * Free-form category, e.g. "oven"; questions can be restricted to it
   *
   * @var {string}
   */
  readonly category: string;

  /**
   * Title of the manual; taken from the PDF metadata or the file name when omitted
   *
   * @var {string}
   */
  readonly title?: string;

  /**
   * Comma-separated ISO 639-1 languages to keep from a multilingual manual, e.g. "ru,uk"; all when omitted
   *
   * @var {string}
   */
  readonly languages?: string;
}
