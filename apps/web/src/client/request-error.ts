/**
 * A failed call to the BFF, with the HTTP status and the API's message
 */
export class RequestError extends Error {
  /**
   * @param {number} status
   * @param {string} message
   */
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'RequestError';
  }
}
