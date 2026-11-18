import { LowestReasoningEffortEnum, MaxTokensParameterEnum } from '@manuals/shared';

/**
 * What a chat model accepts in a request; kept in the model catalog, never derived from the provider
 */
export interface IChatModelCapabilities {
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

  /**
   * reasoning_effort sent when no reasoning is wanted: "none" or, for gpt-5 models, "minimal"; ignored by other adapters
   *
   * @var {LowestReasoningEffortEnum}
   */
  readonly lowestReasoningEffort: LowestReasoningEffortEnum;
}
