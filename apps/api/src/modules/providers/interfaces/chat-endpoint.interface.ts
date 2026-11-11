import { ChatAdapterEnum, ChatProviderEnum, MaxTokensParameterEnum } from '@manuals/shared';

/**
 * A chat provider resolved from its preset and the environment: which adapter speaks to it, where and with what
 */
export interface IChatEndpoint {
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

  /**
   * Name of the output token limit in this OpenAI-compatible dialect; ignored by other adapters
   *
   * @var {MaxTokensParameterEnum}
   */
  readonly maxTokensParameter: MaxTokensParameterEnum;

  /**
   * Whether the model accepts reasoning_effort; ignored by other adapters
   *
   * @var {boolean}
   */
  readonly supportsReasoningEffort: boolean;

  /**
   * Whether the model accepts temperature; reasoning models of OpenAI accept only the default and reject 0
   *
   * @var {boolean}
   */
  readonly supportsTemperature: boolean;
}
