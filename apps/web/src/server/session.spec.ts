/**
 * @jest-environment node
 */
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

import {
  clearSessionCookie,
  getCurrentUser,
  isRefreshDue,
  readTokenLifetime,
  refreshSession,
  setSessionCookie,
  signInThroughAPI
} from './session';

jest.mock('next/headers', () => ({ cookies: jest.fn() }));

const USER = { id: 'user-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', workspace_id: 'workspace-1' };
const SESSION = { token: 'token-1', expires_at: '2030-01-02T03:04:05.000Z', user: USER };

/**
 * Unsigned token with the given payload; the web app never checks signatures, the API does
 *
 * @param {unknown} payload
 *
 * @returns {string}
 */
const tokenWith = (payload: unknown): string => `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;

/**
 * Makes next/headers return a cookie store holding the given session cookie
 *
 * @param {string | undefined} token
 *
 * @returns {void}
 */
const useRequestCookie = (token: string | undefined): void => {
  const store = new NextRequest('http://localhost/', { headers: token ? { cookie: `manuals_session=${token}` } : {} }).cookies;

  jest.mocked(cookies).mockResolvedValue(store as unknown as Awaited<ReturnType<typeof cookies>>);
};

describe('session (unit)', () => {
  beforeEach(() => {
    process.env['API_URL'] = 'http://api.test';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['API_URL'];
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

  describe('refreshSession', () => {
    it('exchanges the token with POST /api/auth/refresh', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION));

      await expect(refreshSession('old')).resolves.toEqual(SESSION);
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://api.test/api/auth/refresh',
        expect.objectContaining({ method: 'POST', headers: { authorization: 'Bearer old' } })
      );
    });

    it('gives null when the API refuses the token', async () => {
      jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ statusCode: 401 }, { status: 401 }));

      await expect(refreshSession('old')).resolves.toBeNull();
    });

    it('throws when the API fails', async () => {
      jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 500 }));

      await expect(refreshSession('old')).rejects.toThrow('POST /api/auth/refresh failed with status 500');
    });
  });

  describe('signInThroughAPI', () => {
    const BODY = '{"email":"jane@example.com","password":"p"}';
    const browserRequest = (): NextRequest => new NextRequest('http://localhost/api/auth/login', { method: 'POST', body: BODY });

    it('keeps the token in the cookie and gives the browser only the user', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION, { status: 201 }));

      const response = await signInThroughAPI('auth/register', browserRequest());

      expect(fetchSpy).toHaveBeenCalledWith('http://api.test/api/auth/register', expect.objectContaining({ method: 'POST', body: BODY }));
      expect(response.status).toBe(201);
      await expect(response.json()).resolves.toEqual(USER);
      expect(response.cookies.get('manuals_session')).toEqual(expect.objectContaining({ value: 'token-1', httpOnly: true }));
    });

    it('passes API errors through with their status and body, without a cookie', async () => {
      const error = { statusCode: 401, code: 'invalid_credentials', message: 'Invalid email or password' };

      jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(error, { status: 401 }));

      const response = await signInThroughAPI('auth/login', browserRequest());

      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual(error);
      expect(response.cookies.get('manuals_session')).toBeUndefined();
    });

    it('answers 502 when the API cannot be reached', async () => {
      jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      const response = await signInThroughAPI('auth/login', browserRequest());

      expect(response.status).toBe(502);
      expect(warnSpy).toHaveBeenCalledWith('Sign-in failed: POST /auth/login: fetch failed');
    });
  });

  describe('getCurrentUser', () => {
    it('reads the user with the cookie token', async () => {
      useRequestCookie('token-1');
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(USER));

      await expect(getCurrentUser()).resolves.toEqual(USER);
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://api.test/api/auth/me',
        expect.objectContaining({ headers: { authorization: 'Bearer token-1' } })
      );
    });

    it('gives null without a cookie, and does not call the API', async () => {
      useRequestCookie(undefined);
      const fetchSpy = jest.spyOn(globalThis, 'fetch');

      await expect(getCurrentUser()).resolves.toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('gives null when the API refuses the token or is down', async () => {
      useRequestCookie('token-1');
      jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(Response.json({ statusCode: 401 }, { status: 401 }))
        .mockRejectedValueOnce(new TypeError('fetch failed'));

      await expect(getCurrentUser()).resolves.toBeNull();
      await expect(getCurrentUser()).resolves.toBeNull();
    });
  });
});
