/**
 * A failed call to the BFF, with the HTTP status, the API's message and its machine-readable code when it sent one
 */
export class RequestError extends Error {
  /**
   * @param {number} status
   * @param {string} message
   * @param {string | undefined} code e.g. "provider_key_missing"
   */
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string
  ) {
    super(message);
    this.name = 'RequestError';
  }
}
