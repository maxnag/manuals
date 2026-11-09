import { HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';

import { APIErrorCodeEnum } from '@manuals/shared';

import { CHAT_PROVIDER_CHAIN } from '../../../constants';
import { ChatProviderUnavailableError } from '../errors/chat-provider-unavailable.error';
import { IChatProvider } from '../interfaces/chat-provider.interface';
import { ILLMRequest, ILLMResult } from '../interfaces/l-l-m-call.interface';

/**
 * Generates with the first available provider of CHAT_PROVIDERS. Switches only when a provider is unavailable
 * (network, timeout, 408 / 409 / 429, 5xx); a rejected request or a bad answer is not retried elsewhere
 */
@Injectable()
export class FallbackChatService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(FallbackChatService.name);

  /**
   * @param {IChatProvider[]} providers
   */
  constructor(@Inject(CHAT_PROVIDER_CHAIN) private readonly providers: readonly IChatProvider[]) {}

  /**
   * Tries the providers in order
   *
   * @param {ILLMRequest} request
   *
   * @throws {ServiceUnavailableException} If every provider is unavailable
   * @throws {Error} If a provider rejects the request or returns an unusable answer
   *
   * @returns {Promise<ILLMResult>}
   */
  async generate(request: ILLMRequest): Promise<ILLMResult> {
    let lastFailure: ChatProviderUnavailableError | undefined;

    for (const provider of this.providers) {
      try {
        const result = await provider.generate(request);

        this.logger.debug({
          message: 'LLM call',
          provider: result.provider,
          model: result.model,
          input_tokens: result.usage.inputTokens,
          cached_input_tokens: result.usage.cachedInputTokens,
          output_tokens: result.usage.outputTokens,
          latency_ms: result.latencyMs,
          truncated: result.truncated
        });

        return result;
      } catch (error) {
        if (!(error instanceof ChatProviderUnavailableError)) {
          throw error;
        }

        this.logger.warn({ message: 'Chat provider unavailable, trying the next one', reason: error.message });
        lastFailure = error;
      }
    }

    throw new ServiceUnavailableException(
      {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: APIErrorCodeEnum.PROVIDERS_UNAVAILABLE,
        message: 'No chat provider is available, try again later'
      },
      { cause: lastFailure }
    );
  }
}
