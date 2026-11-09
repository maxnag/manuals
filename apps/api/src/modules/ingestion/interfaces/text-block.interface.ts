import { TextBlockTypeEnum } from '@manuals/shared';

/**
 * A structural unit of a document — heading, paragraph or table — before chunking
 */
export interface ITextBlock {
  /**
   * Structural kind
   *
   * @var {TextBlockTypeEnum}
   */
  readonly type: TextBlockTypeEnum;

  /**
   * Text; lines of a paragraph or table rows are separated by "\n"
   *
   * @var {string}
   */
  readonly text: string;

  /**
   * Page the block comes from; null for formats without pages
   *
   * @var {number | null}
   */
  readonly page: number | null;

  /**
   * Heading path the block belongs to, e.g. "5. Cleaning and maintenance › Pump filter"
   *
   * @var {string | null}
   */
  readonly section: string | null;

  /**
   * ISO 639-1 language; null until detected or when detection is not reliable
   *
   * @var {string | null}
   */
  readonly language: string | null;
}
