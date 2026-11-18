import OpenAI, { APIConnectionError, APIError } from 'openai';
import { ChatCompletion, ChatCompletionCreateParamsNonStreaming } from 'openai/resources/chat/completions';

import { MaxTokensParameterEnum, ReasoningEffortEnum } from '@manuals/shared';

import { CHAT_MAX_RETRIES } from '../../../constants';
import { isTransientStatus, toChatProviderError, toKeyRejection } from '../helpers/provider-error.helper';
import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';
import { IChatProvider } from '../interfaces/chat-provider.interface';
import { ILLMRequest, ILLMResult } from '../interfaces/l-l-m-call.interface';

/**
 * Chat through any OpenAI-compatible API: Ollama, OpenAI, DeepSeek, Gemini, vLLM, LM Studio…
 */
export class OpenAICompatibleChatProvider implements IChatProvider {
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
   * @var {OpenAI}
   */
  private readonly client: OpenAI;

  /**
   * @param {IChatEndpoint} endpoint
   */
  constructor(private readonly endpoint: IChatEndpoint) {
    this.provider = endpoint.provider;
    this.model = endpoint.model;
    this.client = new OpenAI({ baseURL: endpoint.baseURL, apiKey: endpoint.apiKey, maxRetries: CHAT_MAX_RETRIES });
  }

  /**
   * Generates one answer with Chat Completions; the system prompt becomes the first message
   *
   * @param {ILLMRequest} request
   *
   * @throws {ProviderKeyRejectedError} If the provider refuses the API key or its account has no money left
   * @throws {ChatProviderUnavailableError} If the provider is unreachable, rate-limited, failing (5xx) or timed out
   * @throws {Error} If the request is rejected or the response has no message
   *
   * @returns {Promise<ILLMResult>}
   */
  async generate(request: ILLMRequest): Promise<ILLMResult> {
    const startedAt = performance.now();
    let completion: ChatCompletion;

    try {
      completion = await this.client.chat.completions.create(this.toParams(request), { timeout: request.timeoutMs });
    } catch (error) {
      const rejection = error instanceof APIError ? toKeyRejection(this.provider, this.model, error.status, error.code) : null;

      if (rejection !== null) {
        throw rejection;
      }

      const transient =
        error instanceof APIConnectionError ||
        (error instanceof APIError && typeof error.status === 'number' && isTransientStatus(error.status));

      throw toChatProviderError(this.provider, this.model, error, transient);
    }

    const [choice] = completion.choices;

    if (choice?.message.content == null) {
      throw new Error(`${this.provider}/${this.model} returned no message`);
    }

    return {
      text: choice.message.content.trim(),
      provider: this.provider,
      model: this.model,
      usage: {
        inputTokens: completion.usage?.prompt_tokens ?? null,
        cachedInputTokens: completion.usage?.prompt_tokens_details?.cached_tokens ?? null,
        outputTokens: completion.usage?.completion_tokens ?? null
      },
      latencyMs: Math.round(performance.now() - startedAt),
      truncated: choice.finish_reason === 'length'
    };
  }

  /**
   * Maps the request to the parameters of this dialect; parameters the model does not accept are left out.
   * The schema of a JSON answer is sent without `strict`:
   * OpenAI strict mode rejects schemas whose `required` does not list every property, Ollama compiles it into a grammar anyway
   *
   * @param {ILLMRequest} request
   *
   * @returns {ChatCompletionCreateParamsNonStreaming}
   */
  private toParams(request: ILLMRequest): ChatCompletionCreateParamsNonStreaming {
    const reasoningEffort =
      request.reasoningEffort === ReasoningEffortEnum.NONE ? this.endpoint.lowestReasoningEffort : request.reasoningEffort;
    const tokenLimit =
      this.endpoint.maxTokensParameter === MaxTokensParameterEnum.MAX_COMPLETION_TOKENS
        ? { max_completion_tokens: request.maxTokens }
        : { max_tokens: request.maxTokens };

    return {
      model: this.model,
      messages: [
        { role: 'system', content: request.system },
        ...request.messages.map(message => ({ role: message.role, content: message.content }))
      ],
      ...(this.endpoint.supportsTemperature && { temperature: request.temperature }),
      ...(this.endpoint.supportsReasoningEffort && { reasoning_effort: reasoningEffort }),
      ...tokenLimit,
      ...(request.responseFormat && {
        response_format: {
          type: 'json_schema',
          json_schema: { name: request.responseFormat.name, schema: { ...request.responseFormat.schema }, strict: false }
        }
      })
    };
  }
}
