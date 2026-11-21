import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CHAT_CATEGORY_MAX_LENGTH, CHAT_QUESTION_MAX_LENGTH, DOCUMENT_CATEGORIES_MAX } from '@manuals/shared';

import { ChatRequestDTO } from './chat.d-t-o';

/**
 * Properties that fail validation of a plain object, as the ValidationPipe would reject them
 */
const invalidPropertiesOf = async (plain: object): Promise<string[]> =>
  (await validate(plainToInstance(ChatRequestDTO, plain))).map(error => error.property);

describe('ChatRequestDTO (unit)', () => {
  it.each([
    ['a question alone', { question: 'E-5?' }],
    ['a question within categories', { question: 'E-5?', categories: ['kitchen', 'oven'] }],
    ['an empty list of categories', { question: 'E-5?', categories: [] }],
    [
      'the longest question and category',
      { question: 'q'.repeat(CHAT_QUESTION_MAX_LENGTH), categories: ['c'.repeat(CHAT_CATEGORY_MAX_LENGTH)] }
    ]
  ])('accepts %s', async (_case, plain) => {
    await expect(invalidPropertiesOf(plain)).resolves.toEqual([]);
  });

  it.each([
    ['no question', {}, ['question']],
    ['an empty question', { question: '' }, ['question']],
    ['a question over the limit', { question: 'q'.repeat(CHAT_QUESTION_MAX_LENGTH + 1) }, ['question']],
    ['an empty category', { question: 'E-5?', categories: ['oven', ' '] }, ['categories']],
    ['a category over the limit', { question: 'E-5?', categories: ['c'.repeat(CHAT_CATEGORY_MAX_LENGTH + 1)] }, ['categories']],
    ['a category that is not text', { question: 'E-5?', categories: [5] }, ['categories']],
    ['a category with a comma', { question: 'E-5?', categories: ['oven,kitchen'] }, ['categories']],
    [
      'more categories than a manual may have',
      { question: 'E-5?', categories: Array.from({ length: DOCUMENT_CATEGORIES_MAX + 1 }, (_, index) => `c${index}`) },
      ['categories']
    ]
  ])('refuses %s', async (_case, plain, expected) => {
    await expect(invalidPropertiesOf(plain)).resolves.toEqual(expected);
  });
});
