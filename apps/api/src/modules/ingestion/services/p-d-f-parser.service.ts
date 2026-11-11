import { Injectable, Logger } from '@nestjs/common';
import { PDFParse } from 'pdf-parse';

import { DocumentFormatEnum } from '@manuals/shared';

import { PDF_MIN_LETTERS_PER_TEXT_PAGE, PDF_PLACEHOLDER_TITLES } from '../../../constants';
import { IOutlineEntry, IParsedDocument } from '../interfaces/parsed-document.interface';

/**
 * The part of a pdf.js outline node this service reads
 */
interface IOutlineNode {
  /**
   * Title of the outline entry
   *
   * @var {string}
   */
  readonly title?: string;

  /**
   * Nested entries
   *
   * @var {readonly IOutlineNode[]}
   */
  readonly items?: readonly IOutlineNode[];
}

/**
 * Title written by an office suite on export: "Microsoft Word - manual.docx"
 */
const OFFICE_EXPORT_TITLE = /^microsoft \w+ - /i;

/**
 * Level of top-level bookmarks; level 1 is reserved for the document title
 */
const TOP_OUTLINE_LEVEL = 2;

/**
 * PDF parser (pdf-parse v2 over pdf.js): text per page, the document title and the bookmarks. Pictures are ignored;
 * scanned pages without a text layer are reported, OCR is out of scope
 */
@Injectable()
export class PDFParserService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(PDFParserService.name);

  /**
   * Parses a PDF file
   *
   * @param {Buffer} content
   * @param {string} sourceFile
   *
   * @throws {Error} If the file is not a readable PDF
   *
   * @returns {Promise<IParsedDocument>}
   */
  async parse(content: Buffer, sourceFile: string): Promise<IParsedDocument> {
    const parser = new PDFParse({ data: new Uint8Array(content) });

    try {
      const info = await parser.getInfo();
      const text = await parser.getText();
      const pages = text.pages.map(page => ({ page: page.num, text: page.text }));
      const scanned = pages.filter(page => (page.text.match(/\p{L}/gu)?.length ?? 0) < PDF_MIN_LETTERS_PER_TEXT_PAGE);

      if (scanned.length > 0) {
        this.logger.warn(`${sourceFile}: ${scanned.length} of ${pages.length} pages have almost no text (scans or pictures)`);
      }

      return {
        format: DocumentFormatEnum.PDF,
        pageCount: text.total,
        pages,
        metadata: { title: this.usableTitle((info.info as Record<string, unknown> | undefined)?.Title) },
        outline: this.flattenOutline(info.outline ?? [], TOP_OUTLINE_LEVEL)
      };
    } finally {
      await parser.destroy();
    }
  }

  /**
   * The title from the PDF metadata, unless it is empty or a placeholder left by a template ("Title", "Untitled")
   *
   * @param {unknown} title
   *
   * @returns {string | undefined}
   */
  private usableTitle(title: unknown): string | undefined {
    if (typeof title !== 'string') {
      return undefined;
    }

    const trimmed = title.trim();

    if (trimmed === '' || PDF_PLACEHOLDER_TITLES.has(trimmed.toLowerCase()) || OFFICE_EXPORT_TITLE.test(trimmed)) {
      return undefined;
    }

    return trimmed;
  }

  /**
   * Bookmarks in document order with their nesting level
   *
   * @param {IOutlineNode[]} nodes
   * @param {number} level
   *
   * @returns {IOutlineEntry[]}
   */
  private flattenOutline(nodes: readonly IOutlineNode[], level: number): IOutlineEntry[] {
    return nodes.flatMap(node => {
      const title = node.title?.trim() ?? '';
      const children = this.flattenOutline(node.items ?? [], level + 1);

      return title === '' ? children : [{ title, level }, ...children];
    });
  }
}
