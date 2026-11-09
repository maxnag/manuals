import { EmbeddingProviderEnum } from '@manuals/shared';

import { EMBEDDING_HOSTED_BASE_URLS, EMBEDDING_PLACEHOLDER_API_KEY } from '../../../constants';
import { EmbeddingEnvType, resolveEmbeddingEndpoint } from './embedding-endpoint.helper';

const env: EmbeddingEnvType = {
  EMBEDDING_PROVIDER: EmbeddingProviderEnum.OLLAMA,
  EMBEDDING_MODEL: 'qwen3-embedding:8b',
  EMBEDDING_DIMS: 1024,
  EMBEDDING_QUERY_INSTRUCTION: 'Retrieve manual passages',
  EMBEDDING_BATCH_SIZE: 16,
  OLLAMA_BASE_URL: 'http://localhost:11434/v1',
  OPENAI_API_KEY: 'sk-openai',
  GEMINI_API_KEY: 'gemini-key',
  CUSTOM_BASE_URL: 'https://vllm.example.com/v1',
  CUSTOM_API_KEY: undefined
};

describe('resolveEmbeddingEndpoint() (unit)', () => {
  it('carries the model settings for every provider', () => {
    expect(resolveEmbeddingEndpoint(env)).toMatchObject({
      provider: 'ollama',
      model: 'qwen3-embedding:8b',
      dims: 1024,
      queryInstruction: 'Retrieve manual passages',
      batchSize: 16
    });
  });

  it.each([
    [EmbeddingProviderEnum.OLLAMA, 'http://localhost:11434/v1', EMBEDDING_PLACEHOLDER_API_KEY],
    [EmbeddingProviderEnum.OPENAI, EMBEDDING_HOSTED_BASE_URLS[EmbeddingProviderEnum.OPENAI], 'sk-openai'],
    [EmbeddingProviderEnum.GEMINI, EMBEDDING_HOSTED_BASE_URLS[EmbeddingProviderEnum.GEMINI], 'gemini-key'],
    [EmbeddingProviderEnum.CUSTOM, 'https://vllm.example.com/v1', EMBEDDING_PLACEHOLDER_API_KEY]
  ])('resolves %s to its base URL and key', (provider, baseURL, apiKey) => {
    expect(resolveEmbeddingEndpoint({ ...env, EMBEDDING_PROVIDER: provider })).toMatchObject({ provider, baseURL, apiKey });
  });

  it('uses the custom key when one is configured', () => {
    expect(resolveEmbeddingEndpoint({ ...env, EMBEDDING_PROVIDER: EmbeddingProviderEnum.CUSTOM, CUSTOM_API_KEY: 'vllm-key' }).apiKey).toBe(
      'vllm-key'
    );
  });
});
