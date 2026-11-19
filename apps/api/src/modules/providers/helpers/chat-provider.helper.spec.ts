import { ChatAdapterEnum, ChatProviderEnum, LowestReasoningEffortEnum, MaxTokensParameterEnum } from '@manuals/shared';

import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';
import { AnthropicChatProvider } from '../services/anthropic-chat.provider';
import { OpenAICompatibleChatProvider } from '../services/open-a-i-compatible-chat.provider';
import { createChatProvider } from './chat-provider.helper';

/**
 * Endpoint of an adapter
 */
const endpoint = (provider: ChatProviderEnum, adapter: ChatAdapterEnum): IChatEndpoint => ({
  provider,
  adapter,
  baseURL: 'https://api.example.com/v1',
  apiKey: 'test-key',
  model: 'test-model',
  maxTokensParameter: MaxTokensParameterEnum.MAX_TOKENS,
  supportsReasoningEffort: true,
  supportsTemperature: true,
  lowestReasoningEffort: LowestReasoningEffortEnum.NONE
});

describe('createChatProvider (unit)', () => {
  it('builds the OpenAI-compatible adapter for an OpenAI-compatible endpoint', () => {
    expect(createChatProvider(endpoint(ChatProviderEnum.OPENAI, ChatAdapterEnum.OPENAI_COMPATIBLE))).toBeInstanceOf(
      OpenAICompatibleChatProvider
    );
  });

  it('builds the native adapter for Anthropic', () => {
    expect(createChatProvider(endpoint(ChatProviderEnum.ANTHROPIC, ChatAdapterEnum.ANTHROPIC))).toBeInstanceOf(AnthropicChatProvider);
  });
});
