import { EmbeddingProviderEnum } from '@manuals/shared';

import { EMBEDDING_HOSTED_BASE_URLS, EMBEDDING_PLACEHOLDER_API_KEY } from '../../../constants';
import { EnvType } from '../../config/helpers/env.helper';
import { IEmbeddingEndpoint } from '../interfaces/embedding-endpoint.interface';

/**
 * Environment variables the embedding endpoint is resolved from
 */
export type EmbeddingEnvType = Pick<
  EnvType,
  | 'EMBEDDING_PROVIDER'
  | 'EMBEDDING_MODEL'
  | 'EMBEDDING_DIMS'
  | 'EMBEDDING_QUERY_INSTRUCTION'
  | 'EMBEDDING_BATCH_SIZE'
  | 'OLLAMA_BASE_URL'
  | 'OPENAI_API_KEY'
  | 'GEMINI_API_KEY'
  | 'CUSTOM_BASE_URL'
  | 'CUSTOM_API_KEY'
>;

/**
 * Resolves the active embedding provider of the configuration to an OpenAI-compatible endpoint.
 * The environment schema has already checked that the provider's variables are present
 *
 * @param {EmbeddingEnvType} env
 *
 * @returns {IEmbeddingEndpoint}
 */
export const resolveEmbeddingEndpoint = (env: EmbeddingEnvType): IEmbeddingEndpoint => {
  const common = {
    provider: env.EMBEDDING_PROVIDER,
    model: env.EMBEDDING_MODEL,
    dims: env.EMBEDDING_DIMS,
    queryInstruction: env.EMBEDDING_QUERY_INSTRUCTION,
    batchSize: env.EMBEDDING_BATCH_SIZE
  };

  switch (env.EMBEDDING_PROVIDER) {
    case EmbeddingProviderEnum.OLLAMA:
      return { ...common, baseURL: env.OLLAMA_BASE_URL, apiKey: EMBEDDING_PLACEHOLDER_API_KEY };
    case EmbeddingProviderEnum.OPENAI:
      return { ...common, baseURL: EMBEDDING_HOSTED_BASE_URLS[EmbeddingProviderEnum.OPENAI], apiKey: env.OPENAI_API_KEY ?? '' };
    case EmbeddingProviderEnum.GEMINI:
      return { ...common, baseURL: EMBEDDING_HOSTED_BASE_URLS[EmbeddingProviderEnum.GEMINI], apiKey: env.GEMINI_API_KEY ?? '' };
    case EmbeddingProviderEnum.CUSTOM:
      return { ...common, baseURL: env.CUSTOM_BASE_URL ?? '', apiKey: env.CUSTOM_API_KEY ?? EMBEDDING_PLACEHOLDER_API_KEY };
  }
};
