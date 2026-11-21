import { DocumentFormatEnum } from '@manuals/shared';

/**
 * Raw text of one page; formats without pages produce a single page with a null number
 */
export interface IParsedPage {
  /**
   * 1-based page number; null for formats without pages
   *
   * @var {number | null}
   */
  readonly page: number | null;

  /**
   * Extracted text of the page
   *
   * @var {string}
   */
  readonly text: string;
}

/**
 * Metadata a document declares about itself (Markdown frontmatter)
 */
export interface IDocumentMetadata {
  /**
   * Categories of the manual in the order they are declared, e.g. ["oven", "kitchen"]
   *
   * @var {string[]}
   */
  readonly categories?: readonly string[];

  /**
   * Human-readable title
   *
   * @var {string}
   */
  readonly title?: string;
}

/**
 * One entry of a PDF outline (bookmarks)
 */
export interface IOutlineEntry {
  /**
   * Bookmark title, as the heading reads in the text
   *
   * @var {string}
   */
  readonly title: string;

  /**
   * Heading level: top-level bookmarks are 2 (level 1 is the document title), their children 3, …
   *
   * @var {number}
   */
  readonly level: number;
}

/**
 * A document after the format-specific parser
 */
export interface IParsedDocument {
  /**
   * Source format
   *
   * @var {DocumentFormatEnum}
   */
  readonly format: DocumentFormatEnum;

  /**
   * Number of pages; null for formats without pages
   *
   * @var {number | null}
   */
  readonly pageCount: number | null;

  /**
   * Text per page, in page order
   *
   * @var {IParsedPage[]}
   */
  readonly pages: readonly IParsedPage[];

  /**
   * Metadata found inside the document
   *
   * @var {IDocumentMetadata}
   */
  readonly metadata: IDocumentMetadata;

  /**
   * PDF bookmarks in document order; empty when the document has none
   *
   * @var {IOutlineEntry[]}
   */
  readonly outline: readonly IOutlineEntry[];
}
