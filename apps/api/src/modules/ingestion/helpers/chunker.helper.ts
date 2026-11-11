import { ChunkTypeEnum, TextBlockTypeEnum } from '@manuals/shared';

import {
  CHUNK_FALLBACK_LOCALE,
  CHUNK_MARKDOWN_TABLE_HEADER_ROWS,
  CHUNK_MERGE_SEPARATOR,
  CHUNK_SECTION_JOINER,
  CHUNK_SEPARATOR_SLACK_TOKENS,
  SECTION_SEPARATOR
} from '../../../constants';
import { IChunkDraft, IChunkingOptions } from '../interfaces/chunk.interface';
import { ITextBlock } from '../interfaces/text-block.interface';

/**
 * What separates a unit from the previous one: a new block, a new line inside a block, or the next sentence
 */
type SeparatorType = '\n\n' | '\n' | ' ';

/**
 * Smallest piece the chunker moves around: a heading, a sentence, or a whole table (part)
 */
interface IUnit {
  /**
   * Text of the unit
   *
   * @var {string}
   */
  readonly text: string;

  /**
   * What separates it from the previous unit when they are joined
   *
   * @var {SeparatorType}
   */
  readonly separator: SeparatorType;

  /**
   * Kind of the block the unit comes from
   *
   * @var {TextBlockTypeEnum}
   */
  readonly kind: TextBlockTypeEnum;

  /**
   * Page of the unit; null for formats without pages
   *
   * @var {number | null}
   */
  readonly page: number | null;

  /**
   * Nearest heading above the unit
   *
   * @var {string | null}
   */
  readonly section: string | null;
}

/**
 * Markdown table separator row: "|---|:---:|"
 */
const MARKDOWN_TABLE_SEPARATOR = /^\|[\s:|-]+\|$/;

/**
 * Splits structural blocks into chunks of at most `maxTokens` tokens:
 * - a chunk never mixes languages (a language change always closes it, without overlap);
 * - a section change closes a chunk that already has `sectionMinTokens`; a smaller one absorbs the next section;
 * - a sentence is never split, unless a single sentence exceeds the limit on its own;
 * - a table is never split, unless it exceeds the limit — then it is split by rows, repeating a Markdown header;
 * - a chunk closed by size passes its trailing sentences (up to `overlapTokens`) to the next one of the same section;
 * - a heading never ends a chunk: it moves to the chunk it introduces
 */
class Chunker {
  /**
   * Finished chunks
   *
   * @var {IChunkDraft[]}
   */
  private readonly drafts: IChunkDraft[] = [];

  /**
   * Units of the chunk being built
   *
   * @var {IUnit[]}
   */
  private units: IUnit[] = [];

  /**
   * Language of the chunk being built
   *
   * @var {string | null}
   */
  private language: string | null = null;

  /**
   * One sentence segmenter per locale
   *
   * @var {Map<string, Intl.Segmenter>}
   */
  private readonly segmenters = new Map<string, Intl.Segmenter>();

  /**
   * @param {IChunkingOptions} options
   * @param {(text: string) => number} countTokens
   */
  constructor(
    private readonly options: IChunkingOptions,
    private readonly countTokens: (text: string) => number
  ) {}

  /**
   * Chunks the blocks in document order
   *
   * @param {ITextBlock[]} blocks
   *
   * @returns {IChunkDraft[]}
   */
  run(blocks: readonly ITextBlock[]): IChunkDraft[] {
    for (const block of blocks) {
      this.addBlock(block);
    }

    this.flush(false);

    return this.mergeSmall(this.drafts);
  }

  /**
   * Merges a chunk below `minTokens` with its neighbour when both share the top-level section and the language
   * and the result fits the limit — leftovers like a lone table caption or "500 mm" are useless on their own
   *
   * @param {IChunkDraft[]} drafts
   *
   * @returns {IChunkDraft[]}
   */
  private mergeSmall(drafts: readonly IChunkDraft[]): IChunkDraft[] {
    const merged: IChunkDraft[] = [];

    for (const draft of drafts) {
      const previous = merged.at(-1);
      const small = previous !== undefined && (draft.tokenCount < this.options.minTokens || previous.tokenCount < this.options.minTokens);

      if (small && this.canMerge(previous, draft)) {
        merged[merged.length - 1] = this.merge(previous, draft);
      } else {
        merged.push(draft);
      }
    }

    return merged.map((draft, index) => ({ ...draft, index }));
  }

  /**
   * Whether two neighbouring chunks may become one
   *
   * @param {IChunkDraft} previous
   * @param {IChunkDraft} next
   *
   * @returns {boolean}
   */
  private canMerge(previous: IChunkDraft, next: IChunkDraft): boolean {
    const topLevel = (section: string | undefined): string | null => section?.split(SECTION_SEPARATOR)[0] ?? null;
    const previousTop = topLevel(previous.section?.split(CHUNK_SECTION_JOINER).at(-1));
    const nextTop = topLevel(next.section?.split(CHUNK_SECTION_JOINER)[0]);

    return (
      previous.language === next.language &&
      previousTop === nextTop &&
      this.countTokens(`${previous.content}${CHUNK_MERGE_SEPARATOR}${next.content}`) <= this.options.maxTokens
    );
  }

  /**
   * One chunk from two neighbours
   *
   * @param {IChunkDraft} previous
   * @param {IChunkDraft} next
   *
   * @returns {IChunkDraft}
   */
  private merge(previous: IChunkDraft, next: IChunkDraft): IChunkDraft {
    const content = `${previous.content}${CHUNK_MERGE_SEPARATOR}${next.content}`;
    const sections = [...new Set([previous.section, next.section].flatMap(section => section?.split(CHUNK_SECTION_JOINER) ?? []))];
    const pages = [previous.pageFrom, previous.pageTo, next.pageFrom, next.pageTo].filter((page): page is number => page !== null);

    return {
      index: previous.index,
      content,
      language: previous.language,
      section: sections.length > 0 ? sections.join(CHUNK_SECTION_JOINER) : null,
      pageFrom: pages.length > 0 ? Math.min(...pages) : null,
      pageTo: pages.length > 0 ? Math.max(...pages) : null,
      type: previous.type === ChunkTypeEnum.TABLE || next.type === ChunkTypeEnum.TABLE ? ChunkTypeEnum.TABLE : ChunkTypeEnum.TEXT,
      tokenCount: this.countTokens(content)
    };
  }

  /**
   * Closes the current chunk at language and section boundaries, then adds the block's units
   *
   * @param {ITextBlock} block
   *
   * @returns {void}
   */
  private addBlock(block: ITextBlock): void {
    const lastUnit = this.units.at(-1);
    const onlyHeadings = this.units.every(unit => unit.kind === TextBlockTypeEnum.HEADING);
    const languageChanges = block.language !== this.language && !onlyHeadings;

    if (lastUnit !== undefined && (languageChanges || this.closesAtSection(lastUnit.section, block.section))) {
      this.flush(false);
    }

    this.language = block.language;

    for (const unit of this.toUnits(block)) {
      this.addUnit(unit);
    }
  }

  /**
   * Whether a section change closes the current chunk: always between top-level sections ("5." → "6."),
   * between subsections of one section only once the chunk has `sectionMinTokens`; never after the preamble
   * before the first section (the document title)
   *
   * @param {string | null} current
   * @param {string | null} next
   *
   * @returns {boolean}
   */
  private closesAtSection(current: string | null, next: string | null): boolean {
    if (current === next || current === null) {
      return false;
    }

    const topLevel = (section: string | null): string | null => section?.split(SECTION_SEPARATOR)[0] ?? null;

    return topLevel(current) !== topLevel(next) || this.tokens(this.units) >= this.options.sectionMinTokens;
  }

  /**
   * Adds a unit, closing the chunk first when the unit does not fit
   *
   * @param {IUnit} unit
   *
   * @returns {void}
   */
  private addUnit(unit: IUnit): void {
    if (this.fits(unit)) {
      this.units.push(unit);

      return;
    }

    this.flush(true);

    if (!this.fits(unit)) {
      this.units = this.units.filter(kept => kept.kind === TextBlockTypeEnum.HEADING);
    }

    if (this.fits(unit)) {
      this.units.push(unit);

      return;
    }

    const budget = Math.max(this.options.maxTokens - this.tokens(this.units) - CHUNK_SEPARATOR_SLACK_TOKENS, this.options.maxTokens / 2);
    const pieces =
      unit.kind === TextBlockTypeEnum.TABLE
        ? this.splitTable(unit.text, budget).map(text => ({ ...unit, text }))
        : this.splitByWords(unit, budget);

    if (pieces.length === 1) {
      this.units.push(unit);

      return;
    }

    for (const piece of pieces) {
      this.addUnit(piece);
    }
  }

  /**
   * Whether the unit fits into the current chunk
   *
   * @param {IUnit} unit
   *
   * @returns {boolean}
   */
  private fits(unit: IUnit): boolean {
    return this.tokens([...this.units, unit]) <= this.options.maxTokens;
  }

  /**
   * Emits the current chunk and starts the next one: with the moved heading, or with the overlap
   *
   * @param {boolean} withOverlap
   *
   * @returns {void}
   */
  private flush(withOverlap: boolean): void {
    const movedHeadings: IUnit[] = [];

    while (this.units.length > 1 && this.units.at(-1)?.kind === TextBlockTypeEnum.HEADING) {
      movedHeadings.unshift(this.units.pop() as IUnit);
    }

    if (this.units.length > 0) {
      this.drafts.push(this.toDraft(this.units));
    }

    if (movedHeadings.length > 0) {
      this.units = movedHeadings;
    } else {
      this.units = withOverlap ? this.overlapOf(this.units) : [];
    }
  }

  /**
   * Trailing sentences of a chunk, of its last section, within the overlap budget; never the whole chunk
   *
   * @param {IUnit[]} units
   *
   * @returns {IUnit[]}
   */
  private overlapOf(units: readonly IUnit[]): IUnit[] {
    const overlap: IUnit[] = [];
    const lastSection = units.at(-1)?.section ?? null;

    for (let index = units.length - 1; index > 0; index--) {
      const unit = units[index] as IUnit;

      if (unit.kind !== TextBlockTypeEnum.PARAGRAPH || unit.section !== lastSection) {
        break;
      }

      if (this.tokens([unit, ...overlap]) > this.options.overlapTokens) {
        break;
      }

      overlap.unshift(unit);
    }

    return overlap;
  }

  /**
   * Builds a chunk draft from its units
   *
   * @param {IUnit[]} units
   *
   * @returns {IChunkDraft}
   */
  private toDraft(units: readonly IUnit[]): IChunkDraft {
    const content = this.render(units);
    const pages = units.flatMap(unit => (unit.page === null ? [] : [unit.page]));
    const sections = [...new Set(units.flatMap(unit => (unit.section === null ? [] : [unit.section])))];

    return {
      index: this.drafts.length,
      content,
      language: this.language,
      section: sections.length > 0 ? sections.join(CHUNK_SECTION_JOINER) : null,
      pageFrom: pages.length > 0 ? Math.min(...pages) : null,
      pageTo: pages.length > 0 ? Math.max(...pages) : null,
      type: units.some(unit => unit.kind === TextBlockTypeEnum.TABLE) ? ChunkTypeEnum.TABLE : ChunkTypeEnum.TEXT,
      tokenCount: this.countTokens(content)
    };
  }

  /**
   * Units of a block: the heading, the sentences of each line, or the table (split by rows when too large)
   *
   * @param {ITextBlock} block
   *
   * @returns {IUnit[]}
   */
  private toUnits(block: ITextBlock): IUnit[] {
    const unit = (text: string, separator: SeparatorType): IUnit => ({
      text,
      separator,
      kind: block.type,
      page: block.page,
      section: block.section
    });

    if (block.type === TextBlockTypeEnum.HEADING) {
      return [unit(block.text, '\n\n')];
    }

    if (block.type === TextBlockTypeEnum.TABLE) {
      return this.splitTable(block.text, this.options.maxTokens).map(part => unit(part, '\n\n'));
    }

    return block.text.split('\n').flatMap((line, lineIndex) =>
      this.sentences(line, block.language).map((sentence, sentenceIndex) => {
        if (sentenceIndex > 0) {
          return unit(sentence, ' ');
        }

        return unit(sentence, lineIndex === 0 ? '\n\n' : '\n');
      })
    );
  }

  /**
   * Sentences of a line, by the locale's segmentation rules
   *
   * @param {string} line
   * @param {string | null} language
   *
   * @returns {string[]}
   */
  private sentences(line: string, language: string | null): string[] {
    const locale = language ?? CHUNK_FALLBACK_LOCALE;
    let segmenter = this.segmenters.get(locale);

    if (segmenter === undefined) {
      segmenter = new Intl.Segmenter(locale, { granularity: 'sentence' });
      this.segmenters.set(locale, segmenter);
    }

    return [...segmenter.segment(line)].map(segment => segment.segment.trim()).filter(Boolean);
  }

  /**
   * A table as one part, or as several parts of whole rows that fit the budget, each repeating a Markdown header
   *
   * @param {string} table
   * @param {number} budget
   *
   * @returns {string[]}
   */
  private splitTable(table: string, budget: number): string[] {
    if (this.countTokens(table) <= budget) {
      return [table];
    }

    const rows = table.split('\n');
    const hasHeader = rows.length > CHUNK_MARKDOWN_TABLE_HEADER_ROWS && MARKDOWN_TABLE_SEPARATOR.test(rows[1] ?? '');
    const header = hasHeader ? rows.slice(0, CHUNK_MARKDOWN_TABLE_HEADER_ROWS) : [];
    const parts: string[] = [];
    let current: string[] = [];

    for (const row of rows.slice(header.length)) {
      if (current.length > 0 && this.countTokens([...header, ...current, row].join('\n')) > budget) {
        parts.push([...header, ...current].join('\n'));
        current = [];
      }

      current.push(row);
    }

    if (current.length > 0) {
      parts.push([...header, ...current].join('\n'));
    }

    return parts;
  }

  /**
   * Splits a unit that does not fit into word runs that fit the budget
   *
   * @param {IUnit} unit
   * @param {number} budget
   *
   * @returns {IUnit[]}
   */
  private splitByWords(unit: IUnit, budget: number): IUnit[] {
    const pieces: IUnit[] = [];
    let words: string[] = [];

    for (const word of unit.text.split(' ')) {
      if (words.length > 0 && this.countTokens([...words, word].join(' ')) > budget) {
        pieces.push({ ...unit, text: words.join(' '), separator: pieces.length === 0 ? unit.separator : ' ' });
        words = [];
      }

      words.push(word);
    }

    pieces.push({ ...unit, text: words.join(' '), separator: pieces.length === 0 ? unit.separator : ' ' });

    return pieces;
  }

  /**
   * Text of a sequence of units
   *
   * @param {IUnit[]} units
   *
   * @returns {string}
   */
  private render(units: readonly IUnit[]): string {
    return units.map((unit, index) => (index === 0 ? unit.text : `${unit.separator}${unit.text}`)).join('');
  }

  /**
   * Token count of a sequence of units as it would be rendered
   *
   * @param {IUnit[]} units
   *
   * @returns {number}
   */
  private tokens(units: readonly IUnit[]): number {
    return this.countTokens(this.render(units));
  }
}

/**
 * Splits structural blocks into chunks; see the rules on the Chunker class
 *
 * @param {ITextBlock[]} blocks
 * @param {IChunkingOptions} options
 * @param {(text: string) => number} countTokens
 *
 * @returns {IChunkDraft[]}
 */
export const chunkBlocks = (
  blocks: readonly ITextBlock[],
  options: IChunkingOptions,
  countTokens: (text: string) => number
): IChunkDraft[] => new Chunker(options, countTokens).run(blocks);
