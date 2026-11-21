import { DOCUMENT_CATEGORIES_MAX, type ICategory } from '@manuals/shared';

/**
 * A name as categories are compared: without regard to case, as the API compares them
 *
 * @param {string} name
 *
 * @returns {string}
 */
export const categoryKey = (name: string): string => name.trim().toLocaleLowerCase();

/**
 * The category of the list with this name, compared without regard to case
 *
 * @param {readonly ICategory[]} categories
 * @param {string} name
 *
 * @returns {ICategory | undefined}
 */
export const findCategory = (categories: readonly ICategory[], name: string): ICategory | undefined => {
  const key = categoryKey(name);

  return categories.find(category => categoryKey(category.category) === key);
};

/**
 * Orders categories by the number of manuals, the most first, then by name
 *
 * @param {ICategory} left
 * @param {ICategory} right
 *
 * @returns {number}
 */
const byDocuments = (left: ICategory, right: ICategory): number =>
  right.documents - left.documents || left.category.localeCompare(right.category);

/**
 * Categories to offer for what is typed, without regard to case: with nothing typed, the ones with the most manuals;
 * otherwise those whose name starts with the text, then those that contain it, each group by the number of manuals
 *
 * @param {readonly ICategory[]} categories
 * @param {string} query
 * @param {number} limit
 *
 * @returns {ICategory[]}
 */
export const rankCategories = (categories: readonly ICategory[], query: string, limit: number): ICategory[] => {
  const key = categoryKey(query);

  if (!key) {
    return categories.toSorted(byDocuments).slice(0, limit);
  }

  const named = categories.map(category => ({ category, name: categoryKey(category.category) }));
  const starting = named.filter(({ name }) => name.startsWith(key)).map(({ category }) => category);
  const containing = named.filter(({ name }) => !name.startsWith(key) && name.includes(key)).map(({ category }) => category);

  return [...starting.toSorted(byDocuments), ...containing.toSorted(byDocuments)].slice(0, limit);
};

/**
 * Categories to send: the chosen ones and the typed text when it is the name of an existing category, under its
 * stored spelling. Typed text that names no category is refused rather than created: "wa" left in the field means
 * "washing" not picked yet far more often than a new category "wa"; a new one is chosen with Enter or its chip
 *
 * @param {readonly string[]} chosen
 * @param {string} typed
 * @param {readonly ICategory[]} known Every category of the workspace
 *
 * @returns {string[] | string} The categories, or why the form cannot be sent
 */
export const categoriesToSend = (chosen: readonly string[], typed: string, known: readonly ICategory[]): string[] | string => {
  const text = typed.trim();

  if (!text || chosen.some(name => categoryKey(name) === categoryKey(text))) {
    return chosen.length > 0 ? [...chosen] : 'Add at least one category';
  }

  const existing = findCategory(known, text);

  if (!existing) {
    return `Press Enter to add "${text}" as a new category, or pick one of the suggestions`;
  }

  return chosen.length < DOCUMENT_CATEGORIES_MAX ? [...chosen, existing.category] : [...chosen];
};
