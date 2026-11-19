import { ChatAdapterEnum, ChatProviderEnum, LowestReasoningEffortEnum, MaxTokensParameterEnum } from '@manuals/shared';

import {
  PROVIDER_DEEPSEEK_BASE_URL,
  PROVIDER_GEMINI_BASE_URL,
  PROVIDER_OPENAI_BASE_URL,
  PROVIDER_PLACEHOLDER_API_KEY
} from '../../../constants';
import { ChatEnvType, resolveChatEndpoint, resolveChatEndpoints } from './chat-endpoint.helper';

const env: ChatEnvType = {
  CHAT_PROVIDERS: [ChatProviderEnum.OLLAMA],
  OLLAMA_BASE_URL: 'http://localhost:11434/v1',
  OLLAMA_CHAT_MODEL: 'qwen3.8:27b-mlx',
  OPENAI_API_KEY: 'sk-openai',
  OPENAI_CHAT_MODEL: 'gpt-model',
  ANTHROPIC_API_KEY: 'sk-ant',
  ANTHROPIC_CHAT_MODEL: 'claude-model',
  DEEPSEEK_API_KEY: 'sk-deepseek',
  DEEPSEEK_CHAT_MODEL: 'deepseek-chat',
  GEMINI_API_KEY: 'gemini-key',
  GEMINI_CHAT_MODEL: 'gemini-model',
  CUSTOM_BASE_URL: 'https://vllm.example.com/v1',
  CUSTOM_API_KEY: undefined,
  CUSTOM_CHAT_MODEL: 'custom-model'
};

describe('chat-endpoint.helper (unit)', () => {
  describe('resolveChatEndpoint()', () => {
    it.each([
      [ChatProviderEnum.OLLAMA, 'http://localhost:11434/v1', PROVIDER_PLACEHOLDER_API_KEY, 'qwen3.8:27b-mlx'],
      [ChatProviderEnum.DEEPSEEK, PROVIDER_DEEPSEEK_BASE_URL, 'sk-deepseek', 'deepseek-chat'],
      [ChatProviderEnum.GEMINI, PROVIDER_GEMINI_BASE_URL, 'gemini-key', 'gemini-model'],
      [ChatProviderEnum.CUSTOM, 'https://vllm.example.com/v1', PROVIDER_PLACEHOLDER_API_KEY, 'custom-model']
    ])('resolves %s to an OpenAI-compatible endpoint with max_tokens', (provider, baseURL, apiKey, model) => {
      expect(resolveChatEndpoint(provider, env)).toEqual({
        provider,
        adapter: ChatAdapterEnum.OPENAI_COMPATIBLE,
        baseURL,
        apiKey,
        model,
        maxTokensParameter: MaxTokensParameterEnum.MAX_TOKENS,
        supportsReasoningEffort: true,
        supportsTemperature: true,
        lowestReasoningEffort: LowestReasoningEffortEnum.NONE
      });
    });

    it('resolves openai to max_completion_tokens: its reasoning models reject max_tokens', () => {
      expect(resolveChatEndpoint(ChatProviderEnum.OPENAI, env)).toMatchObject({
        adapter: ChatAdapterEnum.OPENAI_COMPATIBLE,
        baseURL: PROVIDER_OPENAI_BASE_URL,
        apiKey: 'sk-openai',
        maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS
      });
    });

    it('sends no temperature to OpenAI and "none" for no reasoning until the catalog says otherwise', () => {
      expect(resolveChatEndpoint(ChatProviderEnum.OPENAI, env)).toMatchObject({
        supportsTemperature: false,
        lowestReasoningEffort: LowestReasoningEffortEnum.NONE
      });
    });

    it('resolves anthropic to the native adapter with the SDK default base URL', () => {
      const endpoint = resolveChatEndpoint(ChatProviderEnum.ANTHROPIC, env);

      expect(endpoint).toMatchObject({ adapter: ChatAdapterEnum.ANTHROPIC, apiKey: 'sk-ant', model: 'claude-model' });
      expect(endpoint.baseURL).toBeUndefined();
    });

    it('uses the custom key when one is set', () => {
      expect(resolveChatEndpoint(ChatProviderEnum.CUSTOM, { ...env, CUSTOM_API_KEY: 'sk-custom' }).apiKey).toBe('sk-custom');
    });
  });

  describe('a provider without its variables', () => {
    const empty: ChatEnvType = { CHAT_PROVIDERS: [], OLLAMA_BASE_URL: 'http://localhost:11434/v1' };

    it.each([
      ChatProviderEnum.OLLAMA,
      ChatProviderEnum.OPENAI,
      ChatProviderEnum.DEEPSEEK,
      ChatProviderEnum.GEMINI,
      ChatProviderEnum.ANTHROPIC
    ])('resolves %s with an empty model, for the env validation to report, not undefined', provider => {
      expect(resolveChatEndpoint(provider, empty).model).toBe('');
    });

    it.each([ChatProviderEnum.OPENAI, ChatProviderEnum.DEEPSEEK, ChatProviderEnum.GEMINI, ChatProviderEnum.ANTHROPIC])(
      'resolves %s with an empty key',
      provider => {
        expect(resolveChatEndpoint(provider, empty).apiKey).toBe('');
      }
    );

    it('resolves custom with an empty base URL and the placeholder key: a local server may need none', () => {
      expect(resolveChatEndpoint(ChatProviderEnum.CUSTOM, empty)).toMatchObject({
        baseURL: '',
        apiKey: PROVIDER_PLACEHOLDER_API_KEY,
        model: ''
      });
    });
  });

  describe('resolveChatEndpoints()', () => {
    it('keeps the order of CHAT_PROVIDERS', () => {
      const chain = [ChatProviderEnum.ANTHROPIC, ChatProviderEnum.OLLAMA, ChatProviderEnum.CUSTOM];

      expect(resolveChatEndpoints({ ...env, CHAT_PROVIDERS: chain }).map(endpoint => endpoint.provider)).toEqual(chain);
    });
  });
});
