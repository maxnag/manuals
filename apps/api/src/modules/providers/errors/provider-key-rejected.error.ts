import { APIErrorCodeEnum } from '@manuals/shared';

/**
 * The provider refused the API key itself: wrong or revoked (401 / 403), or its account has no money left
 * (429 insufficient_quota). Retrying or switching providers will not help — the user has to fix the key, so this is
 * neither a "provider unavailable" for the fallback chain nor a server error. The message never quotes the provider's
 * error text: it may echo part of the key
 */
export class ProviderKeyRejectedError extends Error {
  /**
   * PROVIDER_KEY_INVALID or PROVIDER_QUOTA_EXCEEDED
   *
   * @var {APIErrorCodeEnum}
   */
  readonly code: APIErrorCodeEnum;

  /**
   * @param {APIErrorCodeEnum} code
   * @param {string} provider
   * @param {string} model
   * @param {number} status HTTP status of the provider
   */
  constructor(code: APIErrorCodeEnum, provider: string, model: string, status: number) {
    super(`${provider}/${model} rejected the API key: HTTP ${status}, ${code}`);
    this.name = ProviderKeyRejectedError.name;
    this.code = code;
  }

  /**
   * What the user should do, in words; also stored as the error of a document that failed to index
   *
   * @returns {string}
   */
  get userMessage(): string {
    return this.code === APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED
      ? 'The account of your API key has no credits left: top it up or change the key in the settings'
      : 'Your API key was rejected by the provider: check or change it in the settings';
  }
}
