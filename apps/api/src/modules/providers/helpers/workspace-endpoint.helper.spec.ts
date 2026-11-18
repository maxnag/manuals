import { ChatAdapterEnum, ChatProviderEnum, LowestReasoningEffortEnum, MaxTokensParameterEnum } from '@manuals/shared';

import { PROVIDER_GEMINI_BASE_URL, PROVIDER_OPENAI_BASE_URL } from '../../../constants';
import { resolveWorkspaceChatEndpoint, resolveWorkspaceEmbeddingEndpoint } from './workspace-endpoint.helper';

const API_KEY = 'sk-proj-0123456789abcdefghij';
const CHAT_MODEL = {
  model: 'gpt-6-luna',
  maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
  supportsReasoningEffort: true,
  supportsTemperature: false,
  lowestReasoningEffort: LowestReasoningEffortEnum.NONE
};
const EMBEDDING_MODEL = {
  model: 'text-embedding-3-small',
  dims: 1536,
  queryInstruction: null,
  scoreThreshold: 0.42,
  duplicateSimilarity: null
};

describe('workspace-endpoint.helper (unit)', () => {
  describe('resolveWorkspaceChatEndpoint()', () => {
    it('reaches OpenAI at its own URL with the user key and the capabilities of the chosen model', () => {
      expect(resolveWorkspaceChatEndpoint('openai', CHAT_MODEL, API_KEY)).toEqual({
        provider: ChatProviderEnum.OPENAI,
        adapter: ChatAdapterEnum.OPENAI_COMPATIBLE,
        baseURL: PROVIDER_OPENAI_BASE_URL,
        apiKey: API_KEY,
        ...CHAT_MODEL
      });
    });

    it('speaks the native API to Anthropic with the SDK default URL', () => {
      const endpoint = resolveWorkspaceChatEndpoint('anthropic', CHAT_MODEL, API_KEY);

      expect(endpoint.adapter).toBe(ChatAdapterEnum.ANTHROPIC);
      expect(endpoint.baseURL).toBeUndefined();
    });

    it.each(['ollama', 'custom', 'unknown'])('never uses a user key for %s: its URL is not fixed in code (SSRF)', provider => {
      expect(() => resolveWorkspaceChatEndpoint(provider, CHAT_MODEL, API_KEY)).toThrow('takes no user API keys');
    });
  });

  describe('resolveWorkspaceEmbeddingEndpoint()', () => {
    it('embeds through the OpenAI-compatible URL of the provider with the catalog model', () => {
      expect(resolveWorkspaceEmbeddingEndpoint('gemini', EMBEDDING_MODEL, API_KEY, 16)).toEqual({
        provider: ChatProviderEnum.GEMINI,
        baseURL: PROVIDER_GEMINI_BASE_URL,
        apiKey: API_KEY,
        model: 'text-embedding-3-small',
        dims: 1536,
        queryInstruction: undefined,
        batchSize: 16
      });
    });

    it('refuses a provider without an OpenAI-compatible embeddings API', () => {
      expect(() => resolveWorkspaceEmbeddingEndpoint('anthropic', EMBEDDING_MODEL, API_KEY, 16)).toThrow(
        'no OpenAI-compatible embeddings API'
      );
    });
  });
});
