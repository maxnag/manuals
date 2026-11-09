import { Test, TestingModule } from '@nestjs/testing';

import { QUERY_TRANSLATION_CACHE_SIZE } from '../../../constants';
import { IQueryTranslation } from '../interfaces/query.interface';
import { TranslationCacheService } from './translation-cache.service';

/**
 * Translation marked with a number, to tell entries apart
 */
const translation = (index: number): IQueryTranslation => ({
  sourceLanguage: 'pl',
  translations: [{ language: 'ru', text: `перевод ${index}` }]
});

describe('TranslationCacheService (unit)', () => {
  let moduleFixture: TestingModule;
  let cache: TranslationCacheService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({ providers: [TranslationCacheService] }).compile();
    cache = moduleFixture.get(TranslationCacheService);
  });

  afterEach(async () => {
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(cache).toBeDefined();
  });

  it('returns what was stored for the same question and languages', () => {
    cache.set('Pytanie', ['uk', 'ru'], translation(1));

    expect(cache.get('Pytanie', ['uk', 'ru'])).toEqual(translation(1));
  });

  it('keeps translations into different languages apart', () => {
    cache.set('Pytanie', ['uk', 'ru'], translation(1));

    expect(cache.get('Pytanie', ['ru'])).toBeUndefined();
    expect(cache.get('Pytanie', ['ru', 'uk'])).toBeUndefined();
  });

  it('cannot confuse a question with a line break for another language list', () => {
    cache.set('b\nquestion', ['a'], translation(1));

    expect(cache.get('question', ['a\nb'])).toBeUndefined();
  });

  it('evicts the least recently used entry when full, and reading an entry makes it recent', () => {
    for (let index = 0; index < QUERY_TRANSLATION_CACHE_SIZE; index += 1) {
      cache.set(`q${index}`, ['ru'], translation(index));
    }

    cache.get('q0', ['ru']);
    cache.set('new', ['ru'], translation(-1));

    expect(cache.get('q0', ['ru'])).toEqual(translation(0));
    expect(cache.get('q1', ['ru'])).toBeUndefined();
    expect(cache.get('new', ['ru'])).toEqual(translation(-1));
  });
});
