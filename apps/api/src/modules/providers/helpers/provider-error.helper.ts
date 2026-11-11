import { APIErrorCodeEnum } from '@manuals/shared';

import {
  PROVIDER_KEY_REJECTED_STATUSES,
  PROVIDER_QUOTA_ERROR_CODE,
  PROVIDER_SERVER_ERROR_MIN_STATUS,
  PROVIDER_TRANSIENT_HTTP_STATUSES
} from '../../../constants';
import { ChatProviderUnavailableError } from '../errors/chat-provider-unavailable.error';
import { ProviderKeyRejectedError } from '../errors/provider-key-rejected.error';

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

/**
 * The error of a call the provider refused because of the API key; null for any other failure.
 * Checked before "transient": a 429 for an empty account must not send the fallback chain on, waiting will not fix it
 *
 * @param {string} provider
 * @param {string} model
 * @param {unknown} status HTTP status of the provider, as the SDK error carries it
 * @param {unknown} code Error code in the body, e.g. "insufficient_quota"
 *
 * @returns {ProviderKeyRejectedError | null}
 */
export const toKeyRejection = (provider: string, model: string, status: unknown, code: unknown): ProviderKeyRejectedError | null => {
  if (typeof status !== 'number') {
    return null;
  }

  if (PROVIDER_KEY_REJECTED_STATUSES.has(status)) {
    return new ProviderKeyRejectedError(APIErrorCodeEnum.PROVIDER_KEY_INVALID, provider, model, status);
  }

  return code === PROVIDER_QUOTA_ERROR_CODE
    ? new ProviderKeyRejectedError(APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED, provider, model, status)
    : null;
};
