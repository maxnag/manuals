/**
 * @jest-environment node
 */
import { isRefreshDue, readTokenLifetime } from './token-lifetime';

/**
 * Unsigned token with the given payload; the web app never checks signatures, the API does
 *
 * @param {unknown} payload
 *
 * @returns {string}
 */
const tokenWith = (payload: unknown): string => `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;

describe('token-lifetime (unit)', () => {
  describe('readTokenLifetime', () => {
    it('reads iat and exp of a JWT', () => {
      expect(readTokenLifetime(tokenWith({ iat: 100, exp: 200, sub: 'user-1' }))).toEqual({ iat: 100, exp: 200 });
    });

    it.each([
      ['not a JWT', 'garbage'],
      ['a payload that is not JSON', 'header.bm90IGpzb24.signature'],
      ['a payload without exp', tokenWith({ iat: 100 })],
      ['a payload with a text exp', tokenWith({ iat: 100, exp: '200' })],
      ['a payload that is null', tokenWith(null)]
    ])('gives null for %s', (_name, token) => {
      expect(readTokenLifetime(token)).toBeNull();
    });
  });

  it('isRefreshDue: not before the middle of the lifetime, from the middle on', () => {
    expect(isRefreshDue({ iat: 100, exp: 200 }, 149)).toBe(false);
    expect(isRefreshDue({ iat: 100, exp: 200 }, 150)).toBe(true);
    expect(isRefreshDue({ iat: 100, exp: 200 }, 199)).toBe(true);
  });
});
