import Anthropic, { APIConnectionError, APIError } from '@anthropic-ai/sdk';
import { Message, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/messages';

import { ReasoningEffortEnum } from '@manuals/shared';

import { CHAT_MAX_RETRIES } from '../../../constants';
import { isTransientStatus, toChatProviderError, toKeyRejection } from '../helpers/provider-error.helper';
import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';
import { IChatProvider } from '../interfaces/chat-provider.interface';
import { ILLMRequest, ILLMResult } from '../interfaces/l-l-m-call.interface';

/**
 * Chat through the native Anthropic Messages API. Differences from OpenAI-compatible APIs the adapter absorbs:
 * the system prompt is a separate parameter, there is no temperature, reasoning is "thinking" with an effort level,
 * the answer is a list of content blocks, usage is reported as input/output tokens
 */
export class AnthropicChatProvider implements IChatProvider {
  /**
   * Preset name
   *
   * @var {string}
   */
  readonly provider: string;

  /**
   * Model name
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * API client
   *
   * @var {Anthropic}
   */
  private readonly client: Anthropic;

  /**
   * @param {IChatEndpoint} endpoint
   */
  constructor(endpoint: IChatEndpoint) {
    this.provider = endpoint.provider;
    this.model = endpoint.model;
    this.client = new Anthropic({ baseURL: endpoint.baseURL, apiKey: endpoint.apiKey, maxRetries: CHAT_MAX_RETRIES });
  }

  /**
   * Generates one answer; the text blocks of the response are joined, thinking blocks are dropped
   *
   * @param {ILLMRequest} request
   *
   * @throws {ProviderKeyRejectedError} If the provider refuses the API key
   * @throws {ChatProviderUnavailableError} If the provider is unreachable, rate-limited, overloaded (5xx) or timed out
   * @throws {Error} If the request is rejected or the response has no text
   *
   * @returns {Promise<ILLMResult>}
   */
  async generate(request: ILLMRequest): Promise<ILLMResult> {
    const startedAt = performance.now();
    let message: Message;

    try {
      message = await this.client.messages.create(this.toParams(request), { timeout: request.timeoutMs });
    } catch (error) {
      const rejection = error instanceof APIError ? toKeyRejection(this.provider, this.model, error.status, undefined) : null;

      if (rejection !== null) {
        throw rejection;
      }

      const transient =
        error instanceof APIConnectionError ||
        (error instanceof APIError && typeof error.status === 'number' && isTransientStatus(error.status));

      throw toChatProviderError(this.provider, this.model, error, transient);
    }

    const text = message.content
      .flatMap(block => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim();

    if (text === '') {
      throw new Error(`${this.provider}/${this.model} returned no text`);
    }

    return {
      text,
      provider: this.provider,
      model: this.model,
      usage: {
        inputTokens: message.usage.input_tokens,
        cachedInputTokens: message.usage.cache_read_input_tokens,
        outputTokens: message.usage.output_tokens
      },
      latencyMs: Math.round(performance.now() - startedAt),
      truncated: message.stop_reason === 'max_tokens'
    };
  }

  /**
   * Maps the request to Messages API parameters. Temperature does not exist in this API and is not sent.
   * The JSON schema is not sent either: structured output would constrain decoding with a grammar that can cut a long
   * string short, so the prompt describes the format and the caller validates the answer.
   * Top-level cache_control caches the static prompt prefix
   *
   * @param {ILLMRequest} request
   *
   * @returns {MessageCreateParamsNonStreaming}
   */
  private toParams(request: ILLMRequest): MessageCreateParamsNonStreaming {
    const reasoning =
      request.reasoningEffort === ReasoningEffortEnum.NONE
        ? { thinking: { type: 'disabled' as const } }
        : { thinking: { type: 'adaptive' as const }, output_config: { effort: request.reasoningEffort } };

    return {
      model: this.model,
      max_tokens: request.maxTokens,
      system: request.system,
      messages: request.messages.map(message => ({ role: message.role, content: message.content })),
      cache_control: { type: 'ephemeral' },
      ...reasoning
    };
  }
}
