import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { EMBEDDING_PROVIDER } from '../../constants';
import { EnvType } from '../config/helpers/env.helper';
import { resolveEmbeddingEndpoint } from './helpers/embedding-endpoint.helper';
import { IEmbeddingProvider } from './interfaces/embedding-provider.interface';
import { OpenAICompatibleEmbeddingProvider } from './services/open-a-i-compatible-embedding.provider';

/**
 * Builds the embedding provider of the configuration
 *
 * @param {ConfigService<EnvType, true>} configService
 *
 * @returns {IEmbeddingProvider}
 */
const createEmbeddingProvider = (configService: ConfigService<EnvType, true>): IEmbeddingProvider =>
  new OpenAICompatibleEmbeddingProvider(
    resolveEmbeddingEndpoint({
      EMBEDDING_PROVIDER: configService.get('EMBEDDING_PROVIDER', { infer: true }),
      EMBEDDING_MODEL: configService.get('EMBEDDING_MODEL', { infer: true }),
      EMBEDDING_DIMS: configService.get('EMBEDDING_DIMS', { infer: true }),
      EMBEDDING_QUERY_INSTRUCTION: configService.get('EMBEDDING_QUERY_INSTRUCTION', { infer: true }),
      EMBEDDING_BATCH_SIZE: configService.get('EMBEDDING_BATCH_SIZE', { infer: true }),
      OLLAMA_BASE_URL: configService.get('OLLAMA_BASE_URL', { infer: true }),
      OPENAI_API_KEY: configService.get('OPENAI_API_KEY', { infer: true }),
      GEMINI_API_KEY: configService.get('GEMINI_API_KEY', { infer: true }),
      CUSTOM_BASE_URL: configService.get('CUSTOM_BASE_URL', { infer: true }),
      CUSTOM_API_KEY: configService.get('CUSTOM_API_KEY', { infer: true })
    })
  );

/**
 * Providers module: the active embedding provider behind the EMBEDDING_PROVIDER token
 */
@Module({
  providers: [{ provide: EMBEDDING_PROVIDER, inject: [ConfigService], useFactory: createEmbeddingProvider }],
  exports: [EMBEDDING_PROVIDER]
})
export class ProvidersModule {}
