import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';

import { SERVER_CHAT_PROVIDER_CHAIN, SERVER_EMBEDDING_PROVIDER } from '../../constants';
import { EnvType } from '../config/helpers/env.helper';
import { ProviderKeyRejectedFilter } from './filters/provider-key-rejected.filter';
import { resolveChatEndpoints } from './helpers/chat-endpoint.helper';
import { createChatProvider } from './helpers/chat-provider.helper';
import { resolveEmbeddingEndpoint } from './helpers/embedding-endpoint.helper';
import { IChatProvider } from './interfaces/chat-provider.interface';
import { IEmbeddingProvider } from './interfaces/embedding-provider.interface';
import { ModelRepository } from './repositories/model.repository';
import { ProviderKeyRepository } from './repositories/provider-key.repository';
import { FallbackChatService } from './services/fallback-chat.service';
import { OpenAICompatibleEmbeddingProvider } from './services/open-a-i-compatible-embedding.provider';
import { ProviderKeyCipherService } from './services/provider-key-cipher.service';
import { WorkspaceProvidersService } from './services/workspace-providers.service';

/**
 * Builds the embedding provider of the server environment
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
 * Builds the fallback chain of CHAT_PROVIDERS at startup; the environment schema has already rejected
 * a chain with a missing key or model, so a misconfiguration never surfaces on the first request
 *
 * @param {ConfigService<EnvType, true>} configService
 *
 * @returns {IChatProvider[]}
 */
const createChatProviderChain = (configService: ConfigService<EnvType, true>): IChatProvider[] =>
  resolveChatEndpoints({
    CHAT_PROVIDERS: configService.get('CHAT_PROVIDERS', { infer: true }),
    OLLAMA_BASE_URL: configService.get('OLLAMA_BASE_URL', { infer: true }),
    OLLAMA_CHAT_MODEL: configService.get('OLLAMA_CHAT_MODEL', { infer: true }),
    OPENAI_API_KEY: configService.get('OPENAI_API_KEY', { infer: true }),
    OPENAI_CHAT_MODEL: configService.get('OPENAI_CHAT_MODEL', { infer: true }),
    ANTHROPIC_API_KEY: configService.get('ANTHROPIC_API_KEY', { infer: true }),
    ANTHROPIC_CHAT_MODEL: configService.get('ANTHROPIC_CHAT_MODEL', { infer: true }),
    DEEPSEEK_API_KEY: configService.get('DEEPSEEK_API_KEY', { infer: true }),
    DEEPSEEK_CHAT_MODEL: configService.get('DEEPSEEK_CHAT_MODEL', { infer: true }),
    GEMINI_API_KEY: configService.get('GEMINI_API_KEY', { infer: true }),
    GEMINI_CHAT_MODEL: configService.get('GEMINI_CHAT_MODEL', { infer: true }),
    CUSTOM_BASE_URL: configService.get('CUSTOM_BASE_URL', { infer: true }),
    CUSTOM_API_KEY: configService.get('CUSTOM_API_KEY', { infer: true }),
    CUSTOM_CHAT_MODEL: configService.get('CUSTOM_CHAT_MODEL', { infer: true })
  }).map(createChatProvider);

/**
 * Providers module. The providers of the server environment stay inside the module: other modules get the providers
 * of a workspace from WorkspaceProvidersService, so no code path can bypass the user's own key
 */
@Module({
  providers: [
    { provide: SERVER_EMBEDDING_PROVIDER, inject: [ConfigService], useFactory: createEmbeddingProvider },
    { provide: SERVER_CHAT_PROVIDER_CHAIN, inject: [ConfigService], useFactory: createChatProviderChain },
    FallbackChatService,
    ModelRepository,
    ProviderKeyRepository,
    ProviderKeyCipherService,
    WorkspaceProvidersService,
    { provide: APP_FILTER, useClass: ProviderKeyRejectedFilter }
  ],
  exports: [FallbackChatService, ModelRepository, ProviderKeyRepository, ProviderKeyCipherService, WorkspaceProvidersService]
})
export class ProvidersModule {}
