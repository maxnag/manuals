/**
 * A signed session token and when it expires
 */
export interface ISessionToken {
  /**
   * JWT for the Authorization header
   *
   * @var {string}
   */
  readonly token: string;

  /**
   * ISO 8601 expiry time of the token
   *
   * @var {string}
   */
  readonly expiresAt: string;
}
