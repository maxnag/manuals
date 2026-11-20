/**
 * Query of GET /api/categories
 */
export interface ICategoriesQuery {
  /**
   * Categories already chosen: they are listed themselves, marked selected, with the other categories of the manuals
   * that have all of them; empty or omitted lists every category of the workspace
   *
   * @var {string[]}
   */
  readonly selected?: readonly string[];
}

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
   * Manuals of the category, in any processing state; with selected categories, only the manuals that have all of
   * them, so for a selected category it is the number of manuals the whole selection matches, 0 included
   *
   * @var {number}
   */
  readonly documents: number;

  /**
   * ISO 639-1 languages of the manuals counted in documents
   *
   * @var {string[]}
   */
  readonly languages: readonly string[];

  /**
   * Whether the category is one of the selected ones, under the spelling the workspace stores. A selected category
   * that is not listed has no manuals anymore
   *
   * @var {boolean}
   */
  readonly selected: boolean;
}
