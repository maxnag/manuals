import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ChatAdapterEnum } from '@manuals/shared';

import { CHAT_PROVIDER_CHAIN, EMBEDDING_PROVIDER } from '../../constants';
import { EnvType } from '../config/helpers/env.helper';
import { resolveChatEndpoints } from './helpers/chat-endpoint.helper';
import { resolveEmbeddingEndpoint } from './helpers/embedding-endpoint.helper';
import { IChatEndpoint } from './interfaces/chat-endpoint.interface';
import { IChatProvider } from './interfaces/chat-provider.interface';
import { IEmbeddingProvider } from './interfaces/embedding-provider.interface';
import { AnthropicChatProvider } from './services/anthropic-chat.provider';
import { FallbackChatService } from './services/fallback-chat.service';
import { OpenAICompatibleChatProvider } from './services/open-a-i-compatible-chat.provider';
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
 * Builds the adapter that speaks the API family of an endpoint
 *
 * @param {IChatEndpoint} endpoint
 *
 * @returns {IChatProvider}
 */
const createChatProvider = (endpoint: IChatEndpoint): IChatProvider => {
  switch (endpoint.adapter) {
    case ChatAdapterEnum.OPENAI_COMPATIBLE:
      return new OpenAICompatibleChatProvider(endpoint);
    case ChatAdapterEnum.ANTHROPIC:
      return new AnthropicChatProvider(endpoint);
  }
};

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
 * Providers module: the active embedding provider behind the EMBEDDING_PROVIDER token
 * and the chat fallback chain behind FallbackChatService
 */
@Module({
  providers: [
    { provide: EMBEDDING_PROVIDER, inject: [ConfigService], useFactory: createEmbeddingProvider },
    { provide: CHAT_PROVIDER_CHAIN, inject: [ConfigService], useFactory: createChatProviderChain },
    FallbackChatService
  ],
  exports: [EMBEDDING_PROVIDER, CHAT_PROVIDER_CHAIN, FallbackChatService]
})
export class ProvidersModule {}
