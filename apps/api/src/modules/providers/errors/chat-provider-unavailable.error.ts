/**
 * The provider cannot answer right now (network error, timeout, 408 / 409 / 429, 5xx) — the fallback chain moves on
 * to the next provider. Any other error means the request or the answer is wrong, and switching would only hide it
 */
export class ChatProviderUnavailableError extends Error {
  /**
   * @param {string} provider
   * @param {string} model
   * @param {Error} cause
   */
  constructor(provider: string, model: string, cause: Error) {
    super(`${provider}/${model} is unavailable: ${cause.message}`, { cause });
    this.name = ChatProviderUnavailableError.name;
  }
}
