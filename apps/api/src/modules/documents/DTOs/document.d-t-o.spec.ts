import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_SOURCE_FILE_MAX_LENGTH } from '@manuals/shared';

import { DocumentFileQueryDTO, DocumentUploadDTO } from './document.d-t-o';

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

  describe('DocumentUploadDTO', () => {
    it('accepts a category alone and with a title and languages', async () => {
      await expect(invalidPropertiesOf(DocumentUploadDTO, { category: 'oven' })).resolves.toEqual([]);
      await expect(invalidPropertiesOf(DocumentUploadDTO, { category: 'oven', title: 'Fictio', languages: 'en,uk' })).resolves.toEqual([]);
    });

    it.each([
      ['no category', {}, ['category']],
      ['an empty category', { category: '' }, ['category']],
      ['a category over the limit', { category: 'c'.repeat(CHAT_CATEGORY_MAX_LENGTH + 1) }, ['category']],
      ['an empty title', { category: 'oven', title: '' }, ['title']],
      ['a title over the limit', { category: 'oven', title: 't'.repeat(DOCUMENT_SOURCE_FILE_MAX_LENGTH + 1) }, ['title']],
      ['languages that are not ISO 639-1 codes', { category: 'oven', languages: 'eng' }, ['languages']],
      ['languages with spaces', { category: 'oven', languages: 'en, uk' }, ['languages']],
      ['upper-case languages', { category: 'oven', languages: 'EN' }, ['languages']]
    ])('refuses %s', async (_case, plain, expected) => {
      await expect(invalidPropertiesOf(DocumentUploadDTO, plain)).resolves.toEqual(expected);
    });

    it('accepts the longest category and title', async () => {
      await expect(
        invalidPropertiesOf(DocumentUploadDTO, {
          category: 'c'.repeat(CHAT_CATEGORY_MAX_LENGTH),
          title: 't'.repeat(DOCUMENT_SOURCE_FILE_MAX_LENGTH)
        })
      ).resolves.toEqual([]);
    });
  });
});
