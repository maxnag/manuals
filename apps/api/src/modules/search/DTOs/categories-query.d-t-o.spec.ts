import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_CATEGORIES_MAX } from '@manuals/shared';

import { CategoriesQueryDTO } from './categories-query.d-t-o';

/**
 * Properties that fail validation of a query, as the ValidationPipe would reject them
 */
const invalidPropertiesOf = async (plain: object): Promise<string[]> =>
  (await validate(plainToInstance(CategoriesQueryDTO, plain))).map(error => error.property);

describe('CategoriesQueryDTO (unit)', () => {
  it.each([
    ['no selection', {}],
    ['one selected category, a single parameter', { selected: 'oven' }],
    ['several, a repeated parameter', { selected: ['kitchen', 'oven'] }],
    ['as many as a manual may have', { selected: Array.from({ length: DOCUMENT_CATEGORIES_MAX }, (_, index) => `c${index}`) }]
  ])('accepts %s', async (_case, plain) => {
    await expect(invalidPropertiesOf(plain)).resolves.toEqual([]);
  });

  it.each([
    ['an empty category', { selected: '' }],
    ['a category of spaces only', { selected: ['oven', '  '] }],
    ['a category with a comma', { selected: 'oven,kitchen' }],
    ['a category over the limit', { selected: 'c'.repeat(CHAT_CATEGORY_MAX_LENGTH + 1) }],
    ['more than a manual may have', { selected: Array.from({ length: DOCUMENT_CATEGORIES_MAX + 1 }, (_, index) => `c${index}`) }]
  ])('refuses %s', async (_case, plain) => {
    await expect(invalidPropertiesOf(plain)).resolves.toEqual(['selected']);
  });
});
