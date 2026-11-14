/**
 * One email: plain text for every client, HTML for those that show it
 */
export interface IMailMessage {
  /**
   * Recipient address
   *
   * @var {string}
   */
  readonly to: string;

  /**
   * Subject line
   *
   * @var {string}
   */
  readonly subject: string;

  /**
   * Plain-text body
   *
   * @var {string}
   */
  readonly text: string;

  /**
   * HTML body; every value in it is already escaped
   *
   * @var {string}
   */
  readonly html: string;
}
