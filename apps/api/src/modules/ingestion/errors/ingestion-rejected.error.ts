/**
 * The file cannot be ingested as it is, and trying again will not change that: an unsupported type, an unreadable PDF,
 * no categories, no text to index. The user has to fix the file or the request, so this is neither an infrastructure
 * failure worth a retry nor a server error. The message is written for the user: it is stored as the error of the
 * document; what the parser said travels as `cause`
 */
export class IngestionRejectedError extends Error {
  /**
   * @param {string} message What is wrong with the file, in words for the user
   * @param {ErrorOptions} options
   */
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = IngestionRejectedError.name;
  }
}
