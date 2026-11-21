import { categoryList, toCategoryList } from './category.helper';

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
});
