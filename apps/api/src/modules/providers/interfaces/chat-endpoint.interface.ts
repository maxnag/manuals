import { ChatAdapterEnum, ChatProviderEnum } from '@manuals/shared';

import { IChatModelCapabilities } from './chat-model-capabilities.interface';

/**
 * A chat provider resolved from its preset and the environment: which adapter speaks to it, where, with what and what
 * the model accepts
 */
export interface IChatEndpoint extends IChatModelCapabilities {
  /**
   * Preset name, e.g. "ollama"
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

  /**
   * API key; local servers accept any non-empty value
   *
   * @var {string}
   */
  readonly apiKey: string;

  /**
   * Model name
   *
   * @var {string}
   */
  readonly model: string;
}
