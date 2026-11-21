import type { ICategory } from '@manuals/shared';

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
