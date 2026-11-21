import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_CATEGORIES_MAX, DOCUMENT_SOURCE_FILE_MAX_LENGTH } from '@manuals/shared';

import { DocumentFileQueryDTO, DocumentUpdateDTO, DocumentUploadDTO } from './document.d-t-o';

/**
 * Properties that fail validation of a plain object, as the ValidationPipe would reject them
 */
const invalidPropertiesOf = async <T extends object>(type: new () => T, plain: object): Promise<string[]> =>
  (await validate(plainToInstance(type, plain))).map(error => error.property);

describe('document DTOs (unit)', () => {
  describe('DocumentFileQueryDTO', () => {
    it.each([{}, { download: 'true' }, { download: 'false' }, { download: '1' }, { download: '0' }])('accepts %o', async query => {
      await expect(invalidPropertiesOf(DocumentFileQueryDTO, query)).resolves.toEqual([]);
    });

    it.each(['maybe', 'yes', ''])('refuses download=%p', async download => {
      await expect(invalidPropertiesOf(DocumentFileQueryDTO, { download })).resolves.toEqual(['download']);
    });
  });

  describe('DocumentUpdateDTO', () => {
    it.each([
      ['one category', { categories: ['oven'] }],
      [
        'as many categories as a manual may have',
        { categories: Array.from({ length: DOCUMENT_CATEGORIES_MAX }, (_, index) => `c${index}`) }
      ],
      ['the longest category', { categories: ['c'.repeat(CHAT_CATEGORY_MAX_LENGTH)] }]
    ])('accepts %s', async (_case, plain) => {
      await expect(invalidPropertiesOf(DocumentUpdateDTO, plain)).resolves.toEqual([]);
    });

    it.each([
      ['no categories', {}],
      ['an empty list', { categories: [] }],
      ['a category of spaces only', { categories: ['oven', '   '] }],
      ['a category with a comma', { categories: ['oven, kitchen'] }],
      ['a category over the limit', { categories: ['c'.repeat(CHAT_CATEGORY_MAX_LENGTH + 1)] }],
      [
        'more categories than a manual may have',
        { categories: Array.from({ length: DOCUMENT_CATEGORIES_MAX + 1 }, (_, index) => `c${index}`) }
      ],
      ['a category that is not a string', { categories: [42] }]
    ])('refuses %s', async (_case, plain) => {
      await expect(invalidPropertiesOf(DocumentUpdateDTO, plain)).resolves.toEqual(['categories']);
    });

    it('trims every category', () => {
      expect(plainToInstance(DocumentUpdateDTO, { categories: [' oven ', 'kitchen'] }).categories).toEqual(['oven', 'kitchen']);
    });
  });

  describe('DocumentUploadDTO', () => {
    it.each([
      ['one category, sent as a single form field', { categories: 'oven' }],
      ['several categories, sent as a repeated field', { categories: ['oven', 'kitchen'] }],
      ['a category with a title and languages', { categories: 'oven', title: 'Fictio', languages: 'en,uk' }],
      [
        'as many categories as a manual may have',
        { categories: Array.from({ length: DOCUMENT_CATEGORIES_MAX }, (_, index) => `c${index}`) }
      ]
    ])('accepts %s', async (_case, plain) => {
      await expect(invalidPropertiesOf(DocumentUploadDTO, plain)).resolves.toEqual([]);
    });

    it.each([
      ['no categories', {}, ['categories']],
      ['an empty list', { categories: [] }, ['categories']],
      ['an empty category', { categories: '' }, ['categories']],
      ['a category of spaces only', { categories: ['oven', '   '] }, ['categories']],
      ['a category with a comma, i.e. several typed as one', { categories: 'oven, kitchen' }, ['categories']],
      ['a category over the limit', { categories: 'c'.repeat(CHAT_CATEGORY_MAX_LENGTH + 1) }, ['categories']],
      [
        'more categories than a manual may have',
        { categories: Array.from({ length: DOCUMENT_CATEGORIES_MAX + 1 }, (_, index) => `c${index}`) },
        ['categories']
      ],
      ['an empty title', { categories: 'oven', title: '' }, ['title']],
      ['a title over the limit', { categories: 'oven', title: 't'.repeat(DOCUMENT_SOURCE_FILE_MAX_LENGTH + 1) }, ['title']],
      ['languages that are not ISO 639-1 codes', { categories: 'oven', languages: 'eng' }, ['languages']],
      ['languages with spaces', { categories: 'oven', languages: 'en, uk' }, ['languages']],
      ['upper-case languages', { categories: 'oven', languages: 'EN' }, ['languages']]
    ])('refuses %s', async (_case, plain, expected) => {
      await expect(invalidPropertiesOf(DocumentUploadDTO, plain)).resolves.toEqual(expected);
    });

    it('accepts the longest category and title, the category with spaces around it', async () => {
      await expect(
        invalidPropertiesOf(DocumentUploadDTO, {
          categories: ` ${'c'.repeat(CHAT_CATEGORY_MAX_LENGTH)} `,
          title: 't'.repeat(DOCUMENT_SOURCE_FILE_MAX_LENGTH)
        })
      ).resolves.toEqual([]);
    });
  });
});
