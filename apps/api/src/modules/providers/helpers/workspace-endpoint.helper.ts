import { ChatAdapterEnum, ChatProviderEnum } from '@manuals/shared';

import { PROVIDER_DEEPSEEK_BASE_URL, PROVIDER_GEMINI_BASE_URL, PROVIDER_OPENAI_BASE_URL } from '../../../constants';
import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';
import { IEmbeddingEndpoint } from '../interfaces/embedding-endpoint.interface';
import { IWorkspaceChatModel, IWorkspaceEmbeddingModel } from '../interfaces/provider-key.interface';

/**
 * Where a provider of a user key is reached
 */
interface IKeyPreset {
  /**
   * Provider
   *
   * @var {ChatProviderEnum}
   */
  readonly provider: ChatProviderEnum;

  /**
   * API family the provider speaks
   *
   * @var {ChatAdapterEnum}
   */
  readonly adapter: ChatAdapterEnum;

  /**
   * Base URL of the API; undefined means the SDK default
   *
   * @var {string}
   */
  readonly baseURL?: string;
}

/**
 * Preset of a provider a user may store a key of. The base URL always comes from code, never from the user or the
 * database: a user-controlled URL would make the server send requests wherever the user points it (SSRF).
 * Ollama and custom servers are reached by a URL of the server environment, so user keys are never used for them
 *
 * @param {string} provider Provider code from the database
 *
 * @throws {Error} If the provider takes no user keys
 *
 * @returns {IKeyPreset}
 */
const keyPreset = (provider: string): IKeyPreset => {
  const code = (Object.values(ChatProviderEnum) as string[]).includes(provider) ? (provider as ChatProviderEnum) : undefined;

  switch (code) {
    case ChatProviderEnum.OPENAI:
      return { provider: code, adapter: ChatAdapterEnum.OPENAI_COMPATIBLE, baseURL: PROVIDER_OPENAI_BASE_URL };
    case ChatProviderEnum.GEMINI:
      return { provider: code, adapter: ChatAdapterEnum.OPENAI_COMPATIBLE, baseURL: PROVIDER_GEMINI_BASE_URL };
    case ChatProviderEnum.DEEPSEEK:
      return { provider: code, adapter: ChatAdapterEnum.OPENAI_COMPATIBLE, baseURL: PROVIDER_DEEPSEEK_BASE_URL };
    case ChatProviderEnum.ANTHROPIC:
      return { provider: code, adapter: ChatAdapterEnum.ANTHROPIC };
    default:
      throw new Error(`Provider "${provider}" takes no user API keys`);
  }
};

/**
 * Chat endpoint of a user key and a chat model of its provider
 *
 * @param {string} provider Provider code
 * @param {IWorkspaceChatModel} chatModel
 * @param {string} apiKey The decrypted key
 *
 * @throws {Error} If the provider takes no user keys
 *
 * @returns {IChatEndpoint}
 */
export const resolveWorkspaceChatEndpoint = (provider: string, chatModel: IWorkspaceChatModel, apiKey: string): IChatEndpoint => ({
  ...keyPreset(provider),
  apiKey,
  model: chatModel.model,
  maxTokensParameter: chatModel.maxTokensParameter,
  supportsReasoningEffort: chatModel.supportsReasoningEffort,
  supportsTemperature: chatModel.supportsTemperature,
  lowestReasoningEffort: chatModel.lowestReasoningEffort
});

/**
 * Embedding endpoint of a user key: the default embedding model of its provider
 *
 * @param {string} provider Provider code
 * @param {IWorkspaceEmbeddingModel} embeddingModel
 * @param {string} apiKey The decrypted key
 * @param {number} batchSize Texts per request
 *
 * @throws {Error} If the provider takes no user keys or has no OpenAI-compatible embeddings API
 *
 * @returns {IEmbeddingEndpoint}
 */
export const resolveWorkspaceEmbeddingEndpoint = (
  provider: string,
  embeddingModel: IWorkspaceEmbeddingModel,
  apiKey: string,
  batchSize: number
): IEmbeddingEndpoint => {
  const preset = keyPreset(provider);

  if (preset.adapter !== ChatAdapterEnum.OPENAI_COMPATIBLE || preset.baseURL === undefined) {
    throw new Error(`Provider "${provider}" has no OpenAI-compatible embeddings API`);
  }

  return {
    provider: preset.provider,
    baseURL: preset.baseURL,
    apiKey,
    model: embeddingModel.model,
    dims: embeddingModel.dims,
    queryInstruction: embeddingModel.queryInstruction ?? undefined,
    batchSize
  };
};
