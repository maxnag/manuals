import { ChatMessageRoleEnum, ReasoningEffortEnum } from '@manuals/shared';

/**
 * One message of the conversation sent to a chat model
 */
export interface ILLMMessage {
  /**
   * Author of the message
   *
   * @var {ChatMessageRoleEnum}
   */
  readonly role: ChatMessageRoleEnum;

  /**
   * Message text
   *
   * @var {string}
   */
  readonly content: string;
}

/**
 * JSON Schema the answer must follow; kept to the subset every provider understands (no $ref / $defs)
 */
export interface ILLMResponseFormat {
  /**
   * Schema name, e.g. "query_translation"
   *
   * @var {string}
   */
  readonly name: string;

  /**
   * JSON Schema of the answer
   *
   * @var {Record<string, unknown>}
   */
  readonly schema: Readonly<Record<string, unknown>>;
}

/**
 * Provider-independent generation request
 */
export interface ILLMRequest {
  /**
   * Static system prompt; data goes into the messages so the prompt prefix stays cacheable
   *
   * @var {string}
   */
  readonly system: string;

  /**
   * Conversation, oldest first
   *
   * @var {ILLMMessage[]}
   */
  readonly messages: readonly ILLMMessage[];

  /**
   * Sampling temperature; adapters whose API has no such parameter ignore it
   *
   * @var {number}
   */
  readonly temperature: number;

  /**
   * Upper bound of generated tokens
   *
   * @var {number}
   */
  readonly maxTokens: number;

  /**
   * Reasoning effort; NONE turns reasoning off
   *
   * @var {ReasoningEffortEnum}
   */
  readonly reasoningEffort: ReasoningEffortEnum;

  /**
   * Timeout of one attempt
   *
   * @var {number}
   */
  readonly timeoutMs: number;

  /**
   * Requests a JSON answer following the schema; the caller still validates it
   *
   * @var {ILLMResponseFormat}
   */
  readonly responseFormat?: ILLMResponseFormat;
}

/**
 * Token usage reported by the provider; null when the provider does not report a value
 */
export interface ILLMUsage {
  /**
   * Prompt tokens
   *
   * @var {number | null}
   */
  readonly inputTokens: number | null;

  /**
   * Prompt tokens served from the provider's prefix cache
   *
   * @var {number | null}
   */
  readonly cachedInputTokens: number | null;

  /**
   * Generated tokens
   *
   * @var {number | null}
   */
  readonly outputTokens: number | null;
}

/**
 * Provider-independent generation result
 */
export interface ILLMResult {
  /**
   * Generated text without reasoning
   *
   * @var {string}
   */
  readonly text: string;

  /**
   * Provider that produced the text
   *
   * @var {string}
   */
  readonly provider: string;

  /**
   * Model that produced the text
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Token usage
   *
   * @var {ILLMUsage}
   */
  readonly usage: ILLMUsage;

  /**
   * Wall time of the call
   *
   * @var {number}
   */
  readonly latencyMs: number;

  /**
   * True when generation stopped at maxTokens; the text is cut off
   *
   * @var {boolean}
   */
  readonly truncated: boolean;
}
