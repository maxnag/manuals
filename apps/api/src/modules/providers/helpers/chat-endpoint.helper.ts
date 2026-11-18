import { ChatAdapterEnum, ChatProviderEnum, LowestReasoningEffortEnum, MaxTokensParameterEnum } from '@manuals/shared';

import {
  PROVIDER_DEEPSEEK_BASE_URL,
  PROVIDER_GEMINI_BASE_URL,
  PROVIDER_OPENAI_BASE_URL,
  PROVIDER_PLACEHOLDER_API_KEY
} from '../../../constants';
import { EnvType } from '../../config/helpers/env.helper';
import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';

/**
 * Environment variables the chat endpoints are resolved from
 */
export type ChatEnvType = Pick<
  EnvType,
  | 'CHAT_PROVIDERS'
  | 'OLLAMA_BASE_URL'
  | 'OLLAMA_CHAT_MODEL'
  | 'OPENAI_API_KEY'
  | 'OPENAI_CHAT_MODEL'
  | 'ANTHROPIC_API_KEY'
  | 'ANTHROPIC_CHAT_MODEL'
  | 'DEEPSEEK_API_KEY'
  | 'DEEPSEEK_CHAT_MODEL'
  | 'GEMINI_API_KEY'
  | 'GEMINI_CHAT_MODEL'
  | 'CUSTOM_BASE_URL'
  | 'CUSTOM_API_KEY'
  | 'CUSTOM_CHAT_MODEL'
>;

/**
 * Preset registry: resolves one provider name to its adapter, default base URL, API dialect, key and model.
 * A new provider is a new case here plus its variables in the environment schema — business code never branches
 * on the provider name. The environment schema has already checked that the provider's variables are present.
 * What the model accepts is a fallback here: the model catalog overrides it for every model it lists. OpenAI sends no
 * temperature by default, as its current chat models are reasoning models that reject anything but the default
 *
 * @param {ChatProviderEnum} provider
 * @param {ChatEnvType} env
 *
 * @returns {IChatEndpoint}
 */
export const resolveChatEndpoint = (provider: ChatProviderEnum, env: ChatEnvType): IChatEndpoint => {
  const openAICompatible = {
    provider,
    adapter: ChatAdapterEnum.OPENAI_COMPATIBLE,
    maxTokensParameter: MaxTokensParameterEnum.MAX_TOKENS,
    supportsReasoningEffort: true,
    supportsTemperature: true,
    lowestReasoningEffort: LowestReasoningEffortEnum.NONE
  };

  switch (provider) {
    case ChatProviderEnum.OLLAMA:
      return {
        ...openAICompatible,
        baseURL: env.OLLAMA_BASE_URL,
        apiKey: PROVIDER_PLACEHOLDER_API_KEY,
        model: env.OLLAMA_CHAT_MODEL ?? ''
      };
    case ChatProviderEnum.OPENAI:
      return {
        ...openAICompatible,
        baseURL: PROVIDER_OPENAI_BASE_URL,
        apiKey: env.OPENAI_API_KEY ?? '',
        model: env.OPENAI_CHAT_MODEL ?? '',
        maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
        supportsTemperature: false
      };
    case ChatProviderEnum.DEEPSEEK:
      return {
        ...openAICompatible,
        baseURL: PROVIDER_DEEPSEEK_BASE_URL,
        apiKey: env.DEEPSEEK_API_KEY ?? '',
        model: env.DEEPSEEK_CHAT_MODEL ?? ''
      };
    case ChatProviderEnum.GEMINI:
      return {
        ...openAICompatible,
        baseURL: PROVIDER_GEMINI_BASE_URL,
        apiKey: env.GEMINI_API_KEY ?? '',
        model: env.GEMINI_CHAT_MODEL ?? ''
      };
    case ChatProviderEnum.CUSTOM:
      return {
        ...openAICompatible,
        baseURL: env.CUSTOM_BASE_URL ?? '',
        apiKey: env.CUSTOM_API_KEY ?? PROVIDER_PLACEHOLDER_API_KEY,
        model: env.CUSTOM_CHAT_MODEL ?? ''
      };
    case ChatProviderEnum.ANTHROPIC:
      return {
        provider,
        adapter: ChatAdapterEnum.ANTHROPIC,
        apiKey: env.ANTHROPIC_API_KEY ?? '',
        model: env.ANTHROPIC_CHAT_MODEL ?? '',
        maxTokensParameter: MaxTokensParameterEnum.MAX_TOKENS,
        supportsReasoningEffort: true,
        supportsTemperature: true,
        lowestReasoningEffort: LowestReasoningEffortEnum.NONE
      };
  }
};

/**
 * Resolves the fallback chain of CHAT_PROVIDERS, in order
 *
 * @param {ChatEnvType} env
 *
 * @returns {IChatEndpoint[]}
 */
export const resolveChatEndpoints = (env: ChatEnvType): IChatEndpoint[] =>
  env.CHAT_PROVIDERS.map(provider => resolveChatEndpoint(provider, env));
