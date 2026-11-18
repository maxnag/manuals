import OpenAI, { APIConnectionError, APIConnectionTimeoutError, APIError } from 'openai';
import { ChatCompletion } from 'openai/resources/chat/completions';

import {
  APIErrorCodeEnum,
  ChatAdapterEnum,
  ChatMessageRoleEnum,
  ChatProviderEnum,
  LowestReasoningEffortEnum,
  MaxTokensParameterEnum,
  ReasoningEffortEnum
} from '@manuals/shared';

import { ChatProviderUnavailableError } from '../errors/chat-provider-unavailable.error';
import { ProviderKeyRejectedError } from '../errors/provider-key-rejected.error';
import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';
import { ILLMRequest } from '../interfaces/l-l-m-call.interface';
import { OpenAICompatibleChatProvider } from './open-a-i-compatible-chat.provider';

const endpoint: IChatEndpoint = {
  provider: ChatProviderEnum.OLLAMA,
  adapter: ChatAdapterEnum.OPENAI_COMPATIBLE,
  baseURL: 'http://localhost:11434/v1',
  apiKey: 'not-needed',
  model: 'qwen3.8:27b-mlx',
  maxTokensParameter: MaxTokensParameterEnum.MAX_TOKENS,
  supportsReasoningEffort: true,
  supportsTemperature: true,
  lowestReasoningEffort: LowestReasoningEffortEnum.NONE
};

const request: ILLMRequest = {
  system: 'Answer from the context only.',
  messages: [{ role: ChatMessageRoleEnum.USER, content: 'Czym jest RAG?' }],
  temperature: 0,
  maxTokens: 200,
  reasoningEffort: ReasoningEffortEnum.NONE,
  timeoutMs: 5_000
};

/**
 * Chat completion as the API returns it
 */
const completion = (content: string | null, finishReason: ChatCompletion.Choice['finish_reason'] = 'stop'): ChatCompletion => ({
  id: 'chatcmpl-1',
  object: 'chat.completion',
  created: 0,
  model: endpoint.model,
  choices: [{ index: 0, message: { role: 'assistant', content, refusal: null }, finish_reason: finishReason, logprobs: null }],
  usage: { prompt_tokens: 36, completion_tokens: 47, total_tokens: 83, prompt_tokens_details: { cached_tokens: 18 } }
});

describe('OpenAICompatibleChatProvider (unit)', () => {
  let provider: OpenAICompatibleChatProvider;
  let createSpy: jest.SpiedFunction<OpenAI['chat']['completions']['create']>;

  const build = (overrides: Partial<IChatEndpoint> = {}): void => {
    provider = new OpenAICompatibleChatProvider({ ...endpoint, ...overrides });
    createSpy = jest.spyOn((provider as unknown as { client: OpenAI }).client.chat.completions, 'create');
  };

  beforeEach(() => {
    build();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(provider).toMatchObject({ provider: 'ollama', model: 'qwen3.8:27b-mlx' });
  });

  describe('generate()', () => {
    it('sends the system prompt first, temperature, reasoning effort, max_tokens and the timeout', async () => {
      createSpy.mockResolvedValue(completion(' Odpowiedź '));

      await provider.generate(request);

      expect(createSpy).toHaveBeenCalledWith(
        {
          model: 'qwen3.8:27b-mlx',
          messages: [
            { role: 'system', content: 'Answer from the context only.' },
            { role: 'user', content: 'Czym jest RAG?' }
          ],
          temperature: 0,
          reasoning_effort: 'none',
          max_tokens: 200
        },
        { timeout: 5_000 }
      );
    });

    it('uses max_completion_tokens in the OpenAI dialect', async () => {
      build({ maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS });
      createSpy.mockResolvedValue(completion('ok'));

      await provider.generate(request);

      const [params] = createSpy.mock.calls[0] ?? [];

      expect(params).toMatchObject({ max_completion_tokens: 200 });
      expect(params).not.toHaveProperty('max_tokens');
    });

    it('asks for a JSON answer by schema without strict mode', async () => {
      createSpy.mockResolvedValue(completion('{"de":"…"}'));
      const schema = { type: 'object', properties: { de: { type: 'string' } }, required: ['de'] };

      await provider.generate({ ...request, responseFormat: { name: 'query_translation', schema } });

      expect(createSpy.mock.calls[0]?.[0]).toMatchObject({
        response_format: { type: 'json_schema', json_schema: { name: 'query_translation', schema, strict: false } }
      });
    });

    it('returns the trimmed text, usage and latency', async () => {
      createSpy.mockResolvedValue(completion(' Odpowiedź '));

      const result = await provider.generate(request);

      expect(result).toMatchObject({
        text: 'Odpowiedź',
        provider: 'ollama',
        model: 'qwen3.8:27b-mlx',
        usage: { inputTokens: 36, cachedInputTokens: 18, outputTokens: 47 },
        truncated: false
      });
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });

    it('reports usage the server does not send as null', async () => {
      createSpy.mockResolvedValue({ ...completion('ok'), usage: undefined });

      expect((await provider.generate(request)).usage).toEqual({ inputTokens: null, cachedInputTokens: null, outputTokens: null });
    });

    it('marks an answer cut by the token limit as truncated', async () => {
      createSpy.mockResolvedValue(completion('1 2 3', 'length'));

      expect((await provider.generate(request)).truncated).toBe(true);
    });

    it('rejects a response without a message', async () => {
      createSpy.mockResolvedValue(completion(null));

      await expect(provider.generate(request)).rejects.toThrow('ollama/qwen3.8:27b-mlx returned no message');
    });

    it.each([
      ['a connection error', new APIConnectionError({ message: 'Connection error.' })],
      ['a timeout', new APIConnectionTimeoutError()],
      ['429', APIError.generate(429, { error: 'rate limit' }, 'rate limit', new Headers())],
      ['503', APIError.generate(503, { error: 'overloaded' }, 'overloaded', new Headers())]
    ])('reports %s as the provider being unavailable', async (_case, error) => {
      createSpy.mockRejectedValue(error);

      await expect(provider.generate(request)).rejects.toBeInstanceOf(ChatProviderUnavailableError);
    });

    it.each([
      ['400', APIError.generate(400, { error: 'bad request' }, 'bad request', new Headers())],
      ['404', APIError.generate(404, { error: 'model not found' }, 'model not found', new Headers())]
    ])('passes %s through: the request is wrong, another provider would only hide it', async (_case, error) => {
      createSpy.mockRejectedValue(error);

      await expect(provider.generate(request)).rejects.toBe(error);
    });

    it('turns 401 into a rejected key: the user has to fix it, another provider would only hide it', async () => {
      createSpy.mockRejectedValue(APIError.generate(401, { error: 'unauthorized' }, 'unauthorized', new Headers()));

      await expect(provider.generate(request)).rejects.toMatchObject({
        name: ProviderKeyRejectedError.name,
        code: APIErrorCodeEnum.PROVIDER_KEY_INVALID
      });
    });

    it('turns 429 insufficient_quota into an empty account, not into "unavailable" that would send the chain on', async () => {
      createSpy.mockRejectedValue(
        APIError.generate(429, { error: { code: 'insufficient_quota', message: 'quota' } }, 'quota', new Headers())
      );

      await expect(provider.generate(request)).rejects.toMatchObject({
        name: ProviderKeyRejectedError.name,
        code: APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED
      });
    });

    it('sends the lowest effort of the model for "no reasoning": gpt-5 models reject "none" and take "minimal"', async () => {
      build({ lowestReasoningEffort: LowestReasoningEffortEnum.MINIMAL });
      createSpy.mockResolvedValue(completion('ok'));

      await provider.generate(request);

      expect(createSpy.mock.calls[0]?.[0]).toMatchObject({ reasoning_effort: 'minimal' });
    });

    it('passes a real reasoning effort as it is, whatever the lowest one of the model', async () => {
      build({ lowestReasoningEffort: LowestReasoningEffortEnum.MINIMAL });
      createSpy.mockResolvedValue(completion('ok'));

      await provider.generate({ ...request, reasoningEffort: ReasoningEffortEnum.LOW });

      expect(createSpy.mock.calls[0]?.[0]).toMatchObject({ reasoning_effort: 'low' });
    });

    it('leaves out temperature and reasoning_effort for a model that rejects them', async () => {
      build({ supportsTemperature: false, supportsReasoningEffort: false });
      createSpy.mockResolvedValue(completion('ok'));

      await provider.generate(request);

      const [params] = createSpy.mock.calls[0] ?? [];

      expect(params).not.toHaveProperty('temperature');
      expect(params).not.toHaveProperty('reasoning_effort');
    });
  });
});
