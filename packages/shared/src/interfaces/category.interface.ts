/**
 * Category of manuals in GET /api/categories
 */
export interface ICategory {
  /**
   * Category name, e.g. "oven"
   *
   * @var {string}
   */
  readonly category: string;

  /**
   * Ready manuals of the category
   *
   * @var {number}
   */
  readonly documents: number;

  /**
   * ISO 639-1 languages of the manuals
   *
   * @var {string[]}
   */
  readonly languages: readonly string[];
}
