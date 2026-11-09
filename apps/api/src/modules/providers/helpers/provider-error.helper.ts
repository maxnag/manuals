import { PROVIDER_SERVER_ERROR_MIN_STATUS, PROVIDER_TRANSIENT_HTTP_STATUSES } from '../../../constants';
import { ChatProviderUnavailableError } from '../errors/chat-provider-unavailable.error';

/**
 * Whether an HTTP status of a provider API means "try again later" rather than "the request is wrong"
 *
 * @param {number} status
 *
 * @returns {boolean}
 */
export const isTransientStatus = (status: number): boolean =>
  PROVIDER_TRANSIENT_HTTP_STATUSES.has(status) || status >= PROVIDER_SERVER_ERROR_MIN_STATUS;

/**
 * Turns a failed SDK call into the error the fallback chain understands: ChatProviderUnavailableError when the failure
 * is transient, the original error otherwise. Each adapter decides "transient" with the error classes of its own SDK
 *
 * @param {string} provider
 * @param {string} model
 * @param {unknown} error
 * @param {boolean} transient
 *
 * @returns {Error}
 */
export const toChatProviderError = (provider: string, model: string, error: unknown, transient: boolean): Error => {
  const cause = error instanceof Error ? error : new Error(String(error));

  return transient ? new ChatProviderUnavailableError(provider, model, cause) : cause;
};
