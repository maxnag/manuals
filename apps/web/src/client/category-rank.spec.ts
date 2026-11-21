import type { ICategory } from '@manuals/shared';

import { categoryKey, findCategory, rankCategories } from './category-rank';

/**
 * Category with the number of its manuals
 *
 * @param {string} name
 * @param {number} documents
 *
 * @returns {ICategory}
 */
const category = (name: string, documents = 1): ICategory => ({ category: name, documents, languages: [], selected: false });

describe('category-rank (unit)', () => {
  describe('categoryKey', () => {
    it.each([
      ['another case', 'TV', 'tv'],
      ['spaces around', '  Kitchen ', 'kitchen'],
      ['Cyrillic', 'Кухня', 'кухня']
    ])('compares names in %s as the same', (_case, name, key) => {
      expect(categoryKey(name)).toBe(key);
    });
  });

  describe('findCategory', () => {
    const categories = [category('Kitchen', 3), category('oven')];

    it('finds a category whatever the case and the spaces around', () => {
      expect(findCategory(categories, ' kitchen ')).toEqual(category('Kitchen', 3));
    });

    it('finds nothing for a part of a name', () => {
      expect(findCategory(categories, 'kit')).toBeUndefined();
    });
  });

  describe('rankCategories', () => {
    it('offers, with nothing typed, the categories with the most manuals first, then by name', () => {
      const ranked = rankCategories([category('washing', 1), category('oven', 3), category('kitchen', 3)], '  ', 8);

      expect(ranked.map(({ category: name }) => name)).toEqual(['kitchen', 'oven', 'washing']);
    });

    it('offers the names that start with the text before those that contain it, each by the number of manuals', () => {
      const categories = [category('microwave oven', 5), category('oven', 1), category('Over-the-range', 2), category('stove', 9)];

      expect(rankCategories(categories, 'OV', 8).map(({ category: name }) => name)).toEqual([
        'Over-the-range',
        'oven',
        'stove',
        'microwave oven'
      ]);
    });

    it('offers nothing when no name contains the text', () => {
      expect(rankCategories([category('oven')], 'fridge', 8)).toEqual([]);
    });

    it('offers at most the limit', () => {
      const categories = Array.from({ length: 10 }, (_, index) => category(`c${index}`));

      expect(rankCategories(categories, '', 8)).toHaveLength(8);
      expect(rankCategories(categories, 'c', 3)).toHaveLength(3);
    });

    it('leaves the given list in its order', () => {
      const categories = [category('a', 1), category('b', 2)];

      rankCategories(categories, '', 8);

      expect(categories.map(({ category: name }) => name)).toEqual(['a', 'b']);
    });
  });
});
