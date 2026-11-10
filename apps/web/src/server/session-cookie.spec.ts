/**
 * @jest-environment node
 */
import { NextResponse } from 'next/server';

import { clearSessionCookie, setSessionCookie } from './session-cookie';

const SESSION = { token: 'token-1', expires_at: '2030-01-02T03:04:05.000Z' };

describe('session-cookie (unit)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('setSessionCookie', () => {
    it('stores the token in an httpOnly, SameSite=Lax cookie that expires with the token, so it outlives the browser', () => {
      const response = NextResponse.next();

      setSessionCookie(response, SESSION);

      expect(response.cookies.get('manuals_session')).toEqual(
        expect.objectContaining({
          value: 'token-1',
          httpOnly: true,
          sameSite: 'lax',
          secure: false,
          path: '/',
          expires: new Date(SESSION.expires_at)
        })
      );
    });

    it('marks the cookie Secure in production', () => {
      jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'production' });
      const response = NextResponse.next();

      setSessionCookie(response, SESSION);

      expect(response.cookies.get('manuals_session')?.secure).toBe(true);
    });
  });

  it('clearSessionCookie expires the cookie', () => {
    const response = NextResponse.next();

    clearSessionCookie(response);

    expect(response.cookies.get('manuals_session')).toEqual(expect.objectContaining({ value: '', expires: new Date(0) }));
  });
});
