import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';

import { ChatMessageRoleEnum, ReasoningEffortEnum } from '@manuals/shared';

import { QUERY_TRANSLATION_MAX_TOKENS, QUERY_TRANSLATION_TIMEOUT_MS } from '../../../constants';
import { readPrompt } from '../../../helpers/prompt.helper';
import { parseJSONAnswer } from '../../providers/helpers/json-answer.helper';
import { IChatProvider } from '../../providers/interfaces/chat-provider.interface';
import { ILLMResponseFormat } from '../../providers/interfaces/l-l-m-call.interface';
import { FallbackChatService } from '../../providers/services/fallback-chat.service';
import { IQueryTranslation, ITranslatedQuery } from '../interfaces/query.interface';
import { TranslationCacheService } from './translation-cache.service';

/**
 * JSON Schema of the answer, in the subset every provider understands. Only the translations are required:
 * the source language is a bonus the code can do without
 */
const TRANSLATION_FORMAT: ILLMResponseFormat = {
  name: 'query_translation',
  schema: {
    type: 'object',
    properties: {
      source_language: { type: 'string' },
      translations: {
        type: 'array',
        items: {
          type: 'object',
          properties: { language: { type: 'string' }, text: { type: 'string' } },
          required: ['language', 'text']
        }
      }
    },
    required: ['translations']
  }
};

/**
 * Validator of the answer; an unusable source language is dropped instead of rejecting the translations
 */
const TRANSLATION_ANSWER = z.object({
  source_language: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z]{2,3}$/)
    .optional()
    .catch(undefined),
  translations: z.array(z.object({ language: z.string().trim().toLowerCase(), text: z.string().trim() }))
});

/**
 * Result when there is nothing to translate or translation failed: search goes on with the question alone
 */
const NO_TRANSLATION: IQueryTranslation = { sourceLanguage: null, translations: [] };

/**
 * Translates a question into the languages of the documents with one cheap LLM call (JSON, reasoning off), so that
 * the search gets a second, same-language signal next to the cross-lingual one of the embedding model.
 * Translation is an improvement, not a requirement: any failure leaves the question untranslated
 */
@Injectable()
export class QueryTranslatorService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(QueryTranslatorService.name);

  /**
   * Static system prompt
   *
   * @var {string}
   */
  private readonly prompt = readPrompt('query-translation.md');

  /**
   * @param {FallbackChatService} fallbackChatService
   * @param {TranslationCacheService} translationCacheService
   */
  constructor(
    private readonly fallbackChatService: FallbackChatService,
    private readonly translationCacheService: TranslationCacheService
  ) {}

  /**
   * Translates a question into each of the languages
   *
   * @param {string} question
   * @param {string[]} languages ISO 639-1 codes
   * @param {IChatProvider[]} chatProviders Chain of the workspace
   *
   * @returns {Promise<IQueryTranslation>} Translations in the requested languages only, never equal to the question
   */
  async translate(question: string, languages: readonly string[], chatProviders: readonly IChatProvider[]): Promise<IQueryTranslation> {
    if (languages.length === 0) {
      return NO_TRANSLATION;
    }

    const cached = this.translationCacheService.get(question, languages);

    if (cached !== undefined) {
      return cached;
    }

    try {
      const result = await this.fallbackChatService.generate(chatProviders, {
        system: this.prompt,
        messages: [
          {
            role: ChatMessageRoleEnum.USER,
            content: `<target_languages>${languages.join(', ')}</target_languages>\n<question>${question}</question>`
          }
        ],
        temperature: 0,
        maxTokens: QUERY_TRANSLATION_MAX_TOKENS,
        reasoningEffort: ReasoningEffortEnum.NONE,
        timeoutMs: QUERY_TRANSLATION_TIMEOUT_MS,
        responseFormat: TRANSLATION_FORMAT
      });
      const answer = parseJSONAnswer(result.text, TRANSLATION_ANSWER);

      if (answer === null) {
        this.logger.warn({ message: 'Query translation is not valid JSON, searching without it', provider: result.provider });

        return NO_TRANSLATION;
      }

      const translation: IQueryTranslation = {
        sourceLanguage: answer.source_language ?? null,
        translations: this.keepUseful(answer.translations, question, languages)
      };

      this.translationCacheService.set(question, languages, translation);

      return translation;
    } catch (error) {
      this.logger.warn({
        message: 'Query translation failed, searching without it',
        reason: error instanceof Error ? error.message : String(error)
      });

      return NO_TRANSLATION;
    }
  }

  /**
   * Keeps one non-empty translation per requested language that differs from the question
   *
   * @param {ITranslatedQuery[]} translations
   * @param {string} question
   * @param {string[]} languages
   *
   * @returns {ITranslatedQuery[]}
   */
  private keepUseful(translations: readonly ITranslatedQuery[], question: string, languages: readonly string[]): ITranslatedQuery[] {
    const kept = new Map<string, ITranslatedQuery>();
    const original = question.trim().toLowerCase();

    for (const translation of translations) {
      const useful = languages.includes(translation.language) && translation.text !== '' && translation.text.toLowerCase() !== original;

      if (useful && !kept.has(translation.language)) {
        kept.set(translation.language, translation);
      }
    }

    return [...kept.values()];
  }
}
