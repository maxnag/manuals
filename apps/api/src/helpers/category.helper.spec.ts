import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_CATEGORIES_MAX } from '@manuals/shared';

import { CATEGORY_LIST_SCHEMA, categoryList, parseDocumentCategories, splitCategories, toCategoryList } from './category.helper';

/**
 * Category names a, b, c, … of the given count
 *
 * @param {number} count
 *
 * @returns {string[]}
 */
const names = (count: number): string[] => Array.from({ length: count }, (_, index) => String.fromCodePoint(97 + index));

describe('category.helper (unit)', () => {
  describe('categoryList', () => {
    it.each([
      ['nothing', undefined, []],
      ['one category, a single field', ' oven ', ['oven']],
      ['several categories, a repeated field', ['oven ', ' kitchen'], ['oven', 'kitchen']]
    ])('lists %s, trimmed', (_case, value, expected) => {
      expect(categoryList(value)).toEqual(expected);
    });
  });

  describe('toCategoryList', () => {
    it('leaves an absent field absent, for @IsOptional', () => {
      expect(toCategoryList({ value: undefined })).toBeUndefined();
    });

    it('turns a single field into a list and trims every name', () => {
      expect(toCategoryList({ value: ' oven ' })).toEqual(['oven']);
      expect(toCategoryList({ value: [' oven', 'kitchen '] })).toEqual(['oven', 'kitchen']);
    });

    it('keeps a value that is not a string for the validators to refuse', () => {
      expect(toCategoryList({ value: [1, 'oven'] })).toEqual([1, 'oven']);
    });
  });

  describe('splitCategories', () => {
    it.each([
      ['a list typed in one line', 'oven, kitchen', ['oven', 'kitchen']],
      ['a list with empty parts and spaces', ' oven ,, kitchen , ', ['oven', 'kitchen']],
      ['one name', 'induction hob', ['induction hob']],
      ['only a separator', ',', []],
      ['an empty line', '', []]
    ])('splits %s', (_case, line, expected) => {
      expect(splitCategories(line)).toEqual(expected);
    });
  });

  describe('CATEGORY_LIST_SCHEMA', () => {
    it('takes an empty filter and a filter of the most categories', () => {
      expect(CATEGORY_LIST_SCHEMA.safeParse([]).success).toBe(true);
      expect(CATEGORY_LIST_SCHEMA.safeParse(names(DOCUMENT_CATEGORIES_MAX)).success).toBe(true);
    });

    it('refuses one category more than a manual can have', () => {
      expect(CATEGORY_LIST_SCHEMA.safeParse(names(DOCUMENT_CATEGORIES_MAX + 1)).success).toBe(false);
    });
  });

  describe('parseDocumentCategories', () => {
    it('returns the names trimmed, in the order given', () => {
      expect(parseDocumentCategories([' oven ', 'kitchen'])).toEqual(['oven', 'kitchen']);
    });

    it('takes the longest name and the most categories', () => {
      expect(parseDocumentCategories(['x'.repeat(CHAT_CATEGORY_MAX_LENGTH)])).toEqual(['x'.repeat(CHAT_CATEGORY_MAX_LENGTH)]);
      expect(parseDocumentCategories(names(DOCUMENT_CATEGORIES_MAX))).toHaveLength(DOCUMENT_CATEGORIES_MAX);
    });

    it.each([
      ['no category', [], /^Too small: expected array to have >=1 items$/],
      ['one category too many', names(DOCUMENT_CATEGORIES_MAX + 1), /^Too big: expected array to have <=5 items$/],
      [
        'a name longer than the API accepts',
        ['oven', 'x'.repeat(CHAT_CATEGORY_MAX_LENGTH + 1)],
        /^category 2: Too big: .*<=100 characters$/
      ],
      ['a name of spaces only', ['   '], /^category 1: Too small/],
      ['a name with the separator', ['oven, kitchen'], /^category 1: must not contain ","$/],
      ['a name that is not a string', [42], /^category 1: Invalid input: expected string/]
    ])('refuses %s with a message in one line', (_case, categories, message) => {
      expect(() => parseDocumentCategories(categories)).toThrow(message);
    });

    it('lists every problem of the list', () => {
      expect(() => parseDocumentCategories(['a,b', ' '])).toThrow(/^category 1: must not contain ","; category 2: Too small/);
    });
  });
});
