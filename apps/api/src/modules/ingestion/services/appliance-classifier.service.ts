import { Injectable, Logger } from '@nestjs/common';

import { ChatMessageRoleEnum, ReasoningEffortEnum } from '@manuals/shared';

import { APPLIANCE_MAX_TOKENS, APPLIANCE_TEXT_CHARS, APPLIANCE_TIMEOUT_MS } from '../../../constants';
import { escapePromptText, readPrompt } from '../../../helpers/prompt.helper';
import { IChatProvider } from '../../providers/interfaces/chat-provider.interface';
import { FallbackChatService } from '../../providers/services/fallback-chat.service';

/**
 * An answer the prompt asks for: 1 to 3 words of letters, e.g. "oven" or "washing machine"
 */
const APPLIANCE_ANSWER = /^\p{L}+(?: \p{L}+){0,2}$/u;

/**
 * Answer of the model when the text does not tell the kind of product
 */
const APPLIANCE_UNKNOWN = 'unknown';

/**
 * Quotes and a final full stop a model may put around a short answer despite the prompt
 */
const APPLIANCE_DECORATION = new Set(['"', "'", '«', '»', '“', '”', '.']);

/**
 * The answer without the decoration around it
 *
 * @param {string} answer
 *
 * @returns {string}
 */
const undecorated = (answer: string): string => {
  const characters = [...answer];
  let start = 0;
  let end = characters.length;

  while (start < end && APPLIANCE_DECORATION.has(characters[start] as string)) {
    start++;
  }

  while (end > start && APPLIANCE_DECORATION.has(characters[end - 1] as string)) {
    end--;
  }

  return characters.slice(start, end).join('');
};

/**
 * Names the kind of product a manual is for with the chat model of the workspace: one short call per document when it
 * is indexed. The name goes into the text every chunk is embedded with, so it must not depend on what the user typed
 * as categories. Any failure or an answer that is not a kind of product leaves the manual without one: it is indexed
 * all the same
 */
@Injectable()
export class ApplianceClassifierService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(ApplianceClassifierService.name);

  /**
   * System prompt of the call
   *
   * @var {string}
   */
  private readonly prompt = readPrompt('appliance.md');

  /**
   * @param {FallbackChatService} fallbackChatService
   */
  constructor(private readonly fallbackChatService: FallbackChatService) {}

  /**
   * The kind of product, e.g. "oven", from the title and the beginning of the text
   *
   * @param {string} title
   * @param {string} text Text of the manual; only its beginning is sent
   * @param {IChatProvider[]} chatProviders Chain of the workspace
   *
   * @returns {Promise<string | null>} Null when there is no chat provider, the call fails, or the text does not tell
   */
  async classify(title: string, text: string, chatProviders: readonly IChatProvider[]): Promise<string | null> {
    if (chatProviders.length === 0) {
      return null;
    }

    try {
      const result = await this.fallbackChatService.generate(chatProviders, {
        system: this.prompt,
        messages: [
          {
            role: ChatMessageRoleEnum.USER,
            content: `<title>${escapePromptText(title)}</title>\n<text>${escapePromptText(text.replaceAll(/\s+/gu, ' ').slice(0, APPLIANCE_TEXT_CHARS))}</text>`
          }
        ],
        temperature: 0,
        maxTokens: APPLIANCE_MAX_TOKENS,
        reasoningEffort: ReasoningEffortEnum.NONE,
        timeoutMs: APPLIANCE_TIMEOUT_MS
      });
      const answer = undecorated(result.text.trim().toLowerCase()).replaceAll(/\s+/gu, ' ').trim();

      if (!APPLIANCE_ANSWER.test(answer)) {
        this.logger.warn({ message: 'The kind of product is not a short name, indexing without it', provider: result.provider });

        return null;
      }

      return answer === APPLIANCE_UNKNOWN ? null : answer;
    } catch (error) {
      this.logger.warn({
        message: 'Naming the kind of product failed, indexing without it',
        reason: error instanceof Error ? error.message : String(error)
      });

      return null;
    }
  }
}
