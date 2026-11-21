import { Injectable } from '@nestjs/common';
import { parse as parseYAML } from 'yaml';

import { DocumentFormatEnum } from '@manuals/shared';

import { IDocumentMetadata, IParsedDocument } from '../interfaces/parsed-document.interface';

/**
 * YAML frontmatter at the very start of a file: "---\n…\n---\n"
 */
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/**
 * Markdown parser: frontmatter → metadata, the rest → one page without a number
 */
@Injectable()
export class MarkdownParserService {
  /**
   * Parses a Markdown file
   *
   * @param {Buffer} content
   *
   * @throws {Error} If the frontmatter is not valid YAML
   *
   * @returns {IParsedDocument}
   */
  parse(content: Buffer): IParsedDocument {
    const text = content.toString('utf8').replace(/^\uFEFF/, '');
    const frontmatter = FRONTMATTER.exec(text);
    const body = frontmatter ? text.slice(frontmatter[0].length) : text;

    return {
      format: DocumentFormatEnum.MARKDOWN,
      pageCount: null,
      pages: [{ page: null, text: body }],
      metadata: frontmatter ? this.readMetadata(frontmatter[1] ?? '') : {},
      outline: []
    };
  }

  /**
   * Picks the known fields from the frontmatter
   *
   * @param {string} yaml
   *
   * @returns {IDocumentMetadata}
   */
  private readMetadata(yaml: string): IDocumentMetadata {
    const data = (parseYAML(yaml) ?? {}) as Record<string, unknown>;

    return {
      categories: this.readCategories(data.categories),
      title: typeof data.title === 'string' ? data.title : undefined
    };
  }

  /**
   * Categories of the frontmatter: a YAML list, or one name as a string. A list with anything but strings is not
   * taken, so the file is refused for having no categories rather than indexed with a part of them
   *
   * @param {unknown} value
   *
   * @returns {string[] | undefined}
   */
  private readCategories(value: unknown): string[] | undefined {
    if (typeof value === 'string') {
      return [value];
    }

    return Array.isArray(value) && value.every(item => typeof item === 'string') ? value : undefined;
  }
}
