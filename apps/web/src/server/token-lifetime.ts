import 'server-only';

import { AUTH_REFRESH_AFTER_SHARE } from '../constants';

/**
 * Issue and expiry claims of a session token, in seconds since the epoch
 */
interface ITokenLifetime {
  /**
   * Issued at, seconds since the epoch
   *
   * @var {number}
   */
  readonly iat: number;

  /**
   * Expires at, seconds since the epoch
   *
   * @var {number}
   */
  readonly exp: number;
}

/**
 * Lifetime claims of a token, read without checking the signature: the API checks it on every call, here the claims
 * only decide when to renew. null for anything that is not a JWT with numeric iat and exp
 *
 * @param {string} token
 *
 * @returns {ITokenLifetime | null}
 */
export const readTokenLifetime = (token: string): ITokenLifetime | null => {
  try {
    const payload: unknown = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));

    if (typeof payload !== 'object' || payload === null) {
      return null;
    }

    const { iat, exp } = payload as Partial<ITokenLifetime>;

    return typeof iat === 'number' && typeof exp === 'number' ? { iat, exp } : null;
  } catch {
    return null;
  }
};

/**
 * Whether a token has passed AUTH_REFRESH_AFTER_SHARE of its lifetime and should be renewed
 *
 * @param {ITokenLifetime} lifetime
 * @param {number} nowSeconds
 *
 * @returns {boolean}
 */
export const isRefreshDue = ({ iat, exp }: ITokenLifetime, nowSeconds: number): boolean =>
  nowSeconds >= iat + (exp - iat) * AUTH_REFRESH_AFTER_SHARE;
