import { ILLMRequest, ILLMResult } from './l-l-m-call.interface';

/**
 * A chat model behind any API. Implementations throw ChatProviderUnavailableError when the provider is down,
 * rate-limited or timed out — the only failure the fallback chain switches providers on
 */
export interface IChatProvider {
  /**
   * Preset name, e.g. "ollama"
   *
   * @var {string}
   */
  readonly provider: string;

  /**
   * Model name, e.g. "qwen3.8:27b-mlx"
   *
   * @var {string}
   */
  readonly model: string;

  /**
   * Generates one answer
   *
   * @param {ILLMRequest} request
   *
   * @throws {ChatProviderUnavailableError} If the provider is unreachable, rate-limited, failing (5xx) or timed out
   * @throws {Error} If the request is rejected (4xx) or the answer is unusable
   *
   * @returns {Promise<ILLMResult>}
   */
  generate(request: ILLMRequest): Promise<ILLMResult>;
}
