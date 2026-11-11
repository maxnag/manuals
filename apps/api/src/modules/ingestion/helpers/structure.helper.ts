import { TextBlockTypeEnum } from '@manuals/shared';

import {
  SECTION_SEPARATOR,
  STRUCTURE_MAX_HEADING_LENGTH,
  STRUCTURE_MAX_HEADING_LINES,
  STRUCTURE_MAX_HEADING_WORDS
} from '../../../constants';
import { leadingErrorCode } from '../../../helpers/error-code.helper';
import { IOutlineEntry, IParsedPage } from '../interfaces/parsed-document.interface';
import { ITextBlock } from '../interfaces/text-block.interface';

/**
 * Markdown heading: "## 6. Error codes"
 */
const MARKDOWN_HEADING = /^(#{1,6})\s+(\S.*)$/;

/**
 * Markdown table row: "| E-1 | … |"
 */
const MARKDOWN_TABLE_ROW = /^\|.*\|$/;

/**
 * List item: "- …", "* …", "1. …", "2) …"
 */
const LIST_ITEM = /^(?:[-*+]|\d+[.)])\s/;

/**
 * A numbering token: "3", "3.", "3.2", "3.2.1"
 */
const NUMBERING_TOKEN = /^\d[\d.]*$/;

/**
 * Text that ends a sentence, so the next line starts a new paragraph
 */
const SENTENCE_END = /[.!?…:;)»"”]$/;

/**
 * A word broken by a hyphen at the end of a line: "темпера-"
 */
const BROKEN_WORD = /\p{L}-$/u;

/**
 * Open headings while walking a document; the path of levels ≥ 2 is the section (level 1 is the title)
 */
class SectionTracker {
  /**
   * Open headings, outermost first
   *
   * @var {{ level: number; text: string }[]}
   */
  private readonly headings: { level: number; text: string }[] = [];

  /**
   * Opens a heading, closing every heading of the same or a deeper level
   *
   * @param {number} level
   * @param {string} text
   *
   * @returns {void}
   */
  open(level: number, text: string): void {
    while ((this.headings.at(-1)?.level ?? 0) >= level) {
      this.headings.pop();
    }

    this.headings.push({ level, text });
  }

  /**
   * Current section path; null before the first heading below the title
   *
   * @returns {string | null}
   */
  get section(): string | null {
    const path = this.headings.filter(heading => heading.level >= 2).map(heading => heading.text);

    return path.length > 0 ? path.join(SECTION_SEPARATOR) : null;
  }
}

/**
 * Builds a block without a language
 *
 * @param {TextBlockTypeEnum} type
 * @param {string} text
 * @param {number | null} page
 * @param {string | null} section
 *
 * @returns {ITextBlock}
 */
const block = (type: TextBlockTypeEnum, text: string, page: number | null, section: string | null): ITextBlock => ({
  type,
  text,
  page,
  section,
  language: null
});

/**
 * Splits Markdown into headings, paragraphs, lists (one paragraph block, item per line) and tables.
 * The heading levels give the section path
 *
 * @param {string} markdown
 *
 * @returns {ITextBlock[]}
 */
export const markdownToBlocks = (markdown: string): ITextBlock[] => {
  const blocks: ITextBlock[] = [];
  const sections = new SectionTracker();
  let paragraph: string[] = [];
  let list: string[] = [];
  let table: string[] = [];

  const flush = (): void => {
    if (paragraph.length > 0) {
      blocks.push(block(TextBlockTypeEnum.PARAGRAPH, paragraph.join(' '), null, sections.section));
    }

    if (list.length > 0) {
      blocks.push(block(TextBlockTypeEnum.PARAGRAPH, list.join('\n'), null, sections.section));
    }

    if (table.length > 0) {
      blocks.push(block(TextBlockTypeEnum.TABLE, table.join('\n'), null, sections.section));
    }

    paragraph = [];
    list = [];
    table = [];
  };

  for (const rawLine of markdown.split('\n')) {
    const line = rawLine.trim();
    const heading = MARKDOWN_HEADING.exec(line);

    if (heading) {
      flush();

      const [, hashes = '#', rawText = ''] = heading;
      let end = rawText.length;

      while (end > 0 && rawText[end - 1] === '#') {
        end--;
      }

      const text = rawText.slice(0, end).trim();

      sections.open(hashes.length, text);
      blocks.push(block(TextBlockTypeEnum.HEADING, text, null, sections.section));
    } else if (line === '') {
      flush();
    } else if (MARKDOWN_TABLE_ROW.test(line)) {
      if (table.length === 0) {
        flush();
      }

      table.push(line);
    } else if (LIST_ITEM.test(line)) {
      if (list.length === 0) {
        flush();
      }

      list.push(line);
    } else if (list.length > 0) {
      list[list.length - 1] += ` ${line}`;
    } else {
      if (table.length > 0) {
        flush();
      }

      paragraph.push(line);
    }
  }

  flush();

  return blocks;
};

/**
 * Whether a plain-text line opens a new paragraph after the given one, rather than continuing it
 *
 * @param {string} previous
 * @param {string} line
 *
 * @returns {boolean}
 */
const continuesPrevious = (previous: string, line: string): boolean =>
  BROKEN_WORD.test(previous) || /^\p{Ll}/u.test(line) || !SENTENCE_END.test(previous);

/**
 * Joins a wrapped line to the previous one; a word broken at a hyphen is glued with the hyphen kept,
 * because a line-end hyphen cannot be told apart from a real one ("microwave-cleaning") without a dictionary
 *
 * @param {string} previous
 * @param {string} line
 *
 * @returns {string}
 */
const joinWrapped = (previous: string, line: string): string => (BROKEN_WORD.test(previous) ? `${previous}${line}` : `${previous} ${line}`);

/**
 * Numbering a plain-text line starts with, without a trailing dot: "3.2 Oven" → "3.2"; null when unnumbered
 *
 * @param {string} line
 *
 * @returns {string | null}
 */
const headingNumbering = (line: string): string | null => {
  const [first = '', rest] = line.split(' ', 2);

  return rest !== undefined && NUMBERING_TOKEN.test(first) ? first.replace(/\.$/, '') : null;
};

/**
 * Whether a plain-text line looks like a heading: short, capitalised or numbered, a single phrase without closing
 * punctuation, and not wrapped onto the next line (which would start in lower case)
 *
 * @param {string} line
 * @param {string} nextLine
 *
 * @returns {boolean}
 */
const looksLikeHeading = (line: string, nextLine: string): boolean => {
  const numbering = headingNumbering(line);
  const withoutNumbering = numbering === null ? line : line.slice(line.indexOf(' ') + 1);

  return (
    line.length <= STRUCTURE_MAX_HEADING_LENGTH &&
    line.split(' ').length <= STRUCTURE_MAX_HEADING_WORDS &&
    /^[\p{Lu}\d]/u.test(line) &&
    /\p{L}/u.test(line) &&
    !/[.,;:!?\-+/(—]$/.test(line) &&
    !/[.!?]\s/.test(withoutNumbering) &&
    !/^\p{Ll}/u.test(nextLine) &&
    leadingErrorCode(line) === null
  );
};

/**
 * Heading level from its numbering: "3" → 2, "3.2" → 3; unnumbered headings are level 2
 *
 * @param {string} line
 *
 * @returns {number}
 */
const headingLevel = (line: string): number => {
  const numbering = headingNumbering(line);

  return numbering === null ? 2 : numbering.split('.').length + 1;
};

/**
 * Characters between a table-of-contents entry and its page number: "1. SAFETY INFORMATION.........2"
 */
const LEADER_CHARACTERS = new Set([' ', '.', '·', '…']);

/**
 * A wrapped heading found in the outline: its full text, level and how many lines it spans
 */
interface IOutlineHeading {
  /**
   * Full heading text, its lines joined
   *
   * @var {string}
   */
  readonly text: string;

  /**
   * Heading level, 1 at the top
   *
   * @var {number}
   */
  readonly level: number;

  /**
   * Lines the heading spans in the text
   *
   * @var {number}
   */
  readonly lineCount: number;
}

/**
 * Comparable form of a heading: case, repeated whitespace and the Unicode hyphen U+2010 do not matter
 *
 * @param {string} text
 *
 * @returns {string}
 */
const headingKey = (text: string): string => text.normalize('NFKC').replaceAll('\u2010', '-').toLowerCase().replaceAll(/\s+/g, ' ').trim();

/**
 * Heading keys of the outline with their level; the first level wins for a repeated title
 *
 * @param {IOutlineEntry[]} outline
 *
 * @returns {Map<string, number>}
 */
const outlineIndexOf = (outline: readonly IOutlineEntry[]): Map<string, number> => {
  const index = new Map<string, number>();

  for (const entry of outline) {
    const key = headingKey(entry.title);

    if (!index.has(key)) {
      index.set(key, entry.level);
    }
  }

  return index;
};

/**
 * Top-level numbers the outline already has a heading for: "3. PRODUCT DESCRIPTION" → "3"
 *
 * @param {IOutlineEntry[]} outline
 *
 * @returns {Set<string>}
 */
const outlineTopNumbersOf = (outline: readonly IOutlineEntry[]): Set<string> =>
  new Set(outline.flatMap(entry => headingNumbering(entry.title) ?? []).filter(numbering => !numbering.includes('.')));

/**
 * A line without its trailing page reference (dot leaders and a page number); null when it has none
 *
 * @param {string} line
 *
 * @returns {string | null}
 */
const withoutPageReference = (line: string): string | null => {
  let end = line.length;

  while (end > 0 && /\d/.test(line[end - 1] ?? '')) {
    end--;
  }

  const digitsStart = end;

  while (end > 0 && LEADER_CHARACTERS.has(line[end - 1] ?? '')) {
    end--;
  }

  return digitsStart === line.length || end === digitsStart ? null : line.slice(0, end);
};

/**
 * Whether a line is a table-of-contents entry: an outline title followed by its page number
 *
 * @param {string} line
 * @param {Map<string, number>} outlineIndex
 *
 * @returns {boolean}
 */
const isContentsEntry = (line: string, outlineIndex: ReadonlyMap<string, number>): boolean => {
  const title = withoutPageReference(line);

  return title !== null && outlineIndex.has(headingKey(title));
};

/**
 * The outline heading starting at a line, possibly wrapped onto the following lines
 *
 * @param {string[]} lines
 * @param {number} start
 * @param {Map<string, number>} outlineIndex
 *
 * @returns {IOutlineHeading | null}
 */
const outlineHeadingAt = (lines: readonly string[], start: number, outlineIndex: ReadonlyMap<string, number>): IOutlineHeading | null => {
  let text = lines[start] ?? '';

  for (let lineCount = 1; lineCount <= STRUCTURE_MAX_HEADING_LINES; lineCount++) {
    const key = headingKey(text);
    const level = outlineIndex.get(key);

    if (level !== undefined) {
      return { text, level, lineCount };
    }

    const next = lines[start + lineCount];

    if (!next || ![...outlineIndex.keys()].some(title => title.startsWith(`${key} `))) {
      return null;
    }

    text = joinWrapped(text, next);
  }

  return null;
};

/**
 * Splits extracted PDF text into blocks. Wrapped lines are rejoined into paragraphs; consecutive lines that start
 * with an error code ("E-3 …") become one table block, with wrapped cell lines glued to their row.
 * Headings come from the PDF outline when it has one: only a line (or a few wrapped lines) equal to a bookmark is a
 * heading, and table-of-contents lines are dropped; a section missing from the outline is still recognised when its
 * heading carries the next top-level number ("11." after "10.") and the outline has no heading with that number —
 * otherwise a numbered picture legend ("4 Heating element" under "3. PRODUCT DESCRIPTION") would open sections. Without an outline, short capitalised lines without
 * closing punctuation that start a new paragraph become headings
 *
 * @param {IParsedPage[]} pages
 * @param {IOutlineEntry[]} outline
 *
 * @returns {ITextBlock[]}
 */
export const plainTextToBlocks = (pages: readonly IParsedPage[], outline: readonly IOutlineEntry[] = []): ITextBlock[] => {
  const blocks: ITextBlock[] = [];
  const sections = new SectionTracker();
  const outlineIndex = outlineIndexOf(outline);
  const useOutline = outlineIndex.size > 0;
  const outlineTopNumbers = outlineTopNumbersOf(outline);
  let lastTopNumber = 0;

  for (const { page, text } of pages) {
    let paragraph: string | null = null;
    let rows: string[] = [];

    const flushParagraph = (): void => {
      if (paragraph !== null) {
        blocks.push(block(TextBlockTypeEnum.PARAGRAPH, paragraph, page, sections.section));
      }

      paragraph = null;
    };

    const flushRows = (): void => {
      if (rows.length > 0) {
        blocks.push(
          block(rows.length > 1 ? TextBlockTypeEnum.TABLE : TextBlockTypeEnum.PARAGRAPH, rows.join('\n'), page, sections.section)
        );
      }

      rows = [];
    };

    const openHeading = (level: number, heading: string): void => {
      const numbering = headingNumbering(heading);

      if (numbering !== null && !numbering.includes('.')) {
        lastTopNumber = +numbering;
      }

      flushParagraph();
      flushRows();
      sections.open(level, heading);
      blocks.push(block(TextBlockTypeEnum.HEADING, heading, page, sections.section));
    };

    const lines = text.split('\n').map(rawLine => rawLine.trim());

    for (let index = 0; index < lines.length; index++) {
      const line = lines[index] ?? '';
      const lastRow = rows.at(-1);
      const outlineHeading = useOutline && line !== '' ? outlineHeadingAt(lines, index, outlineIndex) : null;

      if (line === '') {
        flushParagraph();
      } else if (outlineHeading !== null) {
        openHeading(outlineHeading.level, outlineHeading.text);
        index += outlineHeading.lineCount - 1;
      } else if (useOutline && isContentsEntry(line, outlineIndex)) {
        flushParagraph();
      } else if (
        useOutline &&
        headingNumbering(line) === `${lastTopNumber + 1}` &&
        !outlineTopNumbers.has(`${lastTopNumber + 1}`) &&
        looksLikeHeading(line, lines[index + 1] ?? '')
      ) {
        openHeading(headingLevel(line), line);
      } else if (leadingErrorCode(line) !== null) {
        flushParagraph();
        rows.push(line);
      } else if (lastRow !== undefined && continuesPrevious(lastRow, line)) {
        rows[rows.length - 1] = joinWrapped(lastRow, line);
      } else if (
        !useOutline &&
        (paragraph === null || !continuesPrevious(paragraph, line)) &&
        looksLikeHeading(line, lines[index + 1] ?? '')
      ) {
        openHeading(headingLevel(line), line);
      } else if (paragraph !== null && continuesPrevious(paragraph, line)) {
        paragraph = joinWrapped(paragraph, line);
      } else {
        flushParagraph();
        flushRows();
        paragraph = line;
      }
    }

    flushParagraph();
    flushRows();
  }

  return blocks;
};
