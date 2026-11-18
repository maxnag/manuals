import Anthropic, { APIConnectionError, APIError } from '@anthropic-ai/sdk';
import { Message } from '@anthropic-ai/sdk/resources/messages';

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
import { AnthropicChatProvider } from './anthropic-chat.provider';

const endpoint: IChatEndpoint = {
  provider: ChatProviderEnum.ANTHROPIC,
  adapter: ChatAdapterEnum.ANTHROPIC,
  apiKey: 'sk-ant-test',
  model: 'claude-model',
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
 * Message as the API returns it
 */
const message = (content: unknown[], stopReason: Message['stop_reason'] = 'end_turn'): Message =>
  ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: endpoint.model,
    content,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 40, output_tokens: 12, cache_read_input_tokens: 30, cache_creation_input_tokens: 0 }
  }) as unknown as Message;

describe('AnthropicChatProvider (unit)', () => {
  let provider: AnthropicChatProvider;
  let createSpy: jest.SpiedFunction<Anthropic['messages']['create']>;

  beforeEach(() => {
    provider = new AnthropicChatProvider(endpoint);
    createSpy = jest.spyOn((provider as unknown as { client: Anthropic }).client.messages, 'create');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(provider).toMatchObject({ provider: 'anthropic', model: 'claude-model' });
  });

  describe('generate()', () => {
    it('sends the system prompt separately, caches the prefix and turns thinking off for NONE', async () => {
      createSpy.mockResolvedValue(message([{ type: 'text', text: 'ok' }]));

      await provider.generate(request);

      expect(createSpy).toHaveBeenCalledWith(
        {
          model: 'claude-model',
          max_tokens: 200,
          system: 'Answer from the context only.',
          messages: [{ role: 'user', content: 'Czym jest RAG?' }],
          cache_control: { type: 'ephemeral' },
          thinking: { type: 'disabled' }
        },
        { timeout: 5_000 }
      );
    });

    it('does not send temperature or a JSON schema: the API has no temperature, the prompt describes the format', async () => {
      createSpy.mockResolvedValue(message([{ type: 'text', text: '{}' }]));

      await provider.generate({ ...request, responseFormat: { name: 'x', schema: { type: 'object' } } });

      const [params] = createSpy.mock.calls[0] ?? [];

      expect(params).not.toHaveProperty('temperature');
      expect(params).not.toHaveProperty('output_config');
    });

    it('turns adaptive thinking on with the requested effort', async () => {
      createSpy.mockResolvedValue(message([{ type: 'text', text: 'ok' }]));

      await provider.generate({ ...request, reasoningEffort: ReasoningEffortEnum.HIGH });

      expect(createSpy.mock.calls[0]?.[0]).toMatchObject({ thinking: { type: 'adaptive' }, output_config: { effort: 'high' } });
    });

    it('joins the text blocks, drops thinking and reports usage', async () => {
      createSpy.mockResolvedValue(
        message([
          { type: 'thinking', thinking: 'let me think', signature: 's' },
          { type: 'text', text: ' Odpo' },
          { type: 'text', text: 'wiedź ' }
        ])
      );

      expect(await provider.generate(request)).toMatchObject({
        text: 'Odpowiedź',
        provider: 'anthropic',
        model: 'claude-model',
        usage: { inputTokens: 40, cachedInputTokens: 30, outputTokens: 12 },
        truncated: false
      });
    });

    it('marks an answer cut by max_tokens as truncated', async () => {
      createSpy.mockResolvedValue(message([{ type: 'text', text: '1 2 3' }], 'max_tokens'));

      expect((await provider.generate(request)).truncated).toBe(true);
    });

    it('rejects a response without text', async () => {
      createSpy.mockResolvedValue(message([{ type: 'thinking', thinking: '…', signature: 's' }]));

      await expect(provider.generate(request)).rejects.toThrow('anthropic/claude-model returned no text');
    });

    it.each([
      ['a connection error', new APIConnectionError({ message: 'Connection error.' })],
      ['429', APIError.generate(429, { error: 'rate limit' }, 'rate limit', new Headers())],
      ['529 overloaded', APIError.generate(529, { error: 'overloaded' }, 'overloaded', new Headers())]
    ])('reports %s as the provider being unavailable', async (_case, error) => {
      createSpy.mockRejectedValue(error);

      await expect(provider.generate(request)).rejects.toBeInstanceOf(ChatProviderUnavailableError);
    });

    it('passes 400 through', async () => {
      const error = APIError.generate(400, { error: 'bad request' }, 'bad request', new Headers());

      createSpy.mockRejectedValue(error);

      await expect(provider.generate(request)).rejects.toBe(error);
    });

    it('turns 401 into a rejected key', async () => {
      createSpy.mockRejectedValue(APIError.generate(401, { error: 'unauthorized' }, 'unauthorized', new Headers()));

      await expect(provider.generate(request)).rejects.toMatchObject({
        name: ProviderKeyRejectedError.name,
        code: APIErrorCodeEnum.PROVIDER_KEY_INVALID
      });
    });
  });
});
