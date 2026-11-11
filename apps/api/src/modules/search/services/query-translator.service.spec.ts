import { createMock } from '@golevelup/ts-jest';
import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ReasoningEffortEnum } from '@manuals/shared';

import { readPrompt } from '../../../helpers/prompt.helper';
import { IChatProvider } from '../../providers/interfaces/chat-provider.interface';
import { ILLMResult } from '../../providers/interfaces/l-l-m-call.interface';
import { FallbackChatService } from '../../providers/services/fallback-chat.service';
import { QueryTranslatorService } from './query-translator.service';
import { TranslationCacheService } from './translation-cache.service';

const QUESTION = 'Jak włączyć blokadę przed dziećmi?';

const CHAT_PROVIDERS: IChatProvider[] = [createMock<IChatProvider>()];

/**
 * Model answer with the given text
 */
const answer = (text: string): ILLMResult => ({
  text,
  provider: 'ollama',
  model: 'qwen',
  usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 },
  latencyMs: 1,
  truncated: false
});

describe('QueryTranslatorService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: QueryTranslatorService;
  let fallbackChatService: FallbackChatService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        QueryTranslatorService,
        TranslationCacheService,
        { provide: FallbackChatService, useValue: createMock<FallbackChatService>() }
      ]
    }).compile();

    service = moduleFixture.get(QueryTranslatorService);
    fallbackChatService = moduleFixture.get(FallbackChatService);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('translate()', () => {
    it('asks for JSON with the static prompt, the data in the user message, temperature 0 and reasoning off', async () => {
      const generateSpy = jest
        .spyOn(fallbackChatService, 'generate')
        .mockResolvedValue(answer('{"source_language": "pl", "translations": []}'));

      await service.translate(QUESTION, ['uk', 'ru'], CHAT_PROVIDERS);

      expect(generateSpy).toHaveBeenCalledWith(
        CHAT_PROVIDERS,
        expect.objectContaining({
          system: readPrompt('query-translation.md'),
          messages: [{ role: 'user', content: `<target_languages>uk, ru</target_languages>\n<question>${QUESTION}</question>` }],
          temperature: 0,
          reasoningEffort: ReasoningEffortEnum.NONE,
          responseFormat: expect.objectContaining({ name: 'query_translation' }) as unknown
        })
      );
    });

    it('returns the source language and one useful translation per requested language', async () => {
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(
        answer(
          JSON.stringify({
            source_language: ' PL ',
            translations: [
              { language: 'RU', text: ' Как включить блокировку от детей? ' },
              { language: 'ru', text: 'Второй перевод на тот же язык' },
              { language: 'de', text: 'Nicht angefragt' },
              { language: 'uk', text: '' }
            ]
          })
        )
      );

      await expect(service.translate(QUESTION, ['uk', 'ru'], CHAT_PROVIDERS)).resolves.toEqual({
        sourceLanguage: 'pl',
        translations: [{ language: 'ru', text: 'Как включить блокировку от детей?' }]
      });
    });

    it('drops a "translation" that repeats the question', async () => {
      jest
        .spyOn(fallbackChatService, 'generate')
        .mockResolvedValue(answer(JSON.stringify({ translations: [{ language: 'ru', text: QUESTION.toUpperCase() }] })));

      await expect(service.translate(QUESTION, ['ru'], CHAT_PROVIDERS)).resolves.toEqual({ sourceLanguage: null, translations: [] });
    });

    it('drops an unusable source language but keeps the translations', async () => {
      jest
        .spyOn(fallbackChatService, 'generate')
        .mockResolvedValue(answer(JSON.stringify({ source_language: 'Polish', translations: [{ language: 'ru', text: 'Вопрос' }] })));

      await expect(service.translate(QUESTION, ['ru'], CHAT_PROVIDERS)).resolves.toEqual({
        sourceLanguage: null,
        translations: [{ language: 'ru', text: 'Вопрос' }]
      });
    });

    it('does not call the model when there is nothing to translate into', async () => {
      const generateSpy = jest.spyOn(fallbackChatService, 'generate');

      await expect(service.translate(QUESTION, [], CHAT_PROVIDERS)).resolves.toEqual({ sourceLanguage: null, translations: [] });
      expect(generateSpy).not.toHaveBeenCalled();
    });

    it('answers a repeated question from the cache', async () => {
      const generateSpy = jest
        .spyOn(fallbackChatService, 'generate')
        .mockResolvedValue(answer(JSON.stringify({ translations: [{ language: 'ru', text: 'Вопрос' }] })));

      await service.translate(QUESTION, ['ru'], CHAT_PROVIDERS);
      await service.translate(QUESTION, ['ru'], CHAT_PROVIDERS);

      expect(generateSpy).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['an answer that is not JSON', () => Promise.resolve(answer('Sorry, I cannot help'))],
      ['unavailable providers', () => Promise.reject(new ServiceUnavailableException())],
      ['a rejected request', () => Promise.reject(new Error('400 bad request'))]
    ])('searches without translations after %s, with a warning, and does not cache the failure', async (_case, failure) => {
      const generateSpy = jest.spyOn(fallbackChatService, 'generate').mockImplementation(failure);
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      await expect(service.translate(QUESTION, ['ru'], CHAT_PROVIDERS)).resolves.toEqual({ sourceLanguage: null, translations: [] });
      await service.translate(QUESTION, ['ru'], CHAT_PROVIDERS);

      expect(warnSpy).toHaveBeenCalledTimes(2);
      expect(generateSpy).toHaveBeenCalledTimes(2);
    });
  });
});
