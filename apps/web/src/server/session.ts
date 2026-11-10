import { cookies } from 'next/headers';
import { type NextRequest, NextResponse } from 'next/server';
import 'server-only';

import type { IAuthResponse, IUser } from '@manuals/shared';

import { AUTH_REFRESH_AFTER_SHARE, SESSION_COOKIE_NAME } from '../constants';
import { apiURL } from './api';

/**
 * Issue and expiry claims of a session token, in seconds since the epoch
 */
interface ITokenLifetime {
  readonly iat: number;
  readonly exp: number;
}

/**
 * Stores the session token in a cookie on the response: httpOnly so scripts (and XSS) cannot read it,
 * SameSite=Lax against CSRF. It expires together with the token, which makes it a persistent cookie:
 * the user stays signed in after the browser is closed and opened again
 *
 * @param {NextResponse} response
 * @param {IAuthResponse} session
 *
 * @returns {void}
 */
export const setSessionCookie = (response: NextResponse, session: Pick<IAuthResponse, 'token' | 'expires_at'>): void => {
  response.cookies.set(SESSION_COOKIE_NAME, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: new Date(session.expires_at)
  });
};

/**
 * Removes the session cookie: signing out, or a token the API no longer accepts
 *
 * @param {NextResponse} response
 *
 * @returns {void}
 */
export const clearSessionCookie = (response: NextResponse): void => {
  response.cookies.delete(SESSION_COOKIE_NAME);
};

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

/**
 * Exchanges a valid token for a new one with the full lifetime
 *
 * @param {string} token
 *
 * @throws {Error} If the API is unreachable or fails
 *
 * @returns {Promise<IAuthResponse | null>} null when the API refuses the token (expired, forged, account gone)
 */
export const refreshSession = async (token: string): Promise<IAuthResponse | null> => {
  const response = await fetch(apiURL('auth/refresh'), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    cache: 'no-store'
  });

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`POST /api/auth/refresh failed with status ${response.status}`);
  }

  return (await response.json()) as IAuthResponse;
};

/**
 * Signs in through the API (register or login) and, on success, keeps the token in the cookie and gives the browser
 * only the user. API errors pass through with their status and body
 *
 * @param {'auth/register' | 'auth/login'} path
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const signInThroughAPI = async (path: 'auth/register' | 'auth/login', request: NextRequest): Promise<NextResponse> => {
  try {
    const upstream = await fetch(apiURL(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
      cache: 'no-store'
    });
    const body: unknown = await upstream.json();

    if (!upstream.ok) {
      return NextResponse.json(body, { status: upstream.status });
    }

    const session = body as IAuthResponse;
    const response = NextResponse.json(session.user, { status: upstream.status });

    setSessionCookie(response, session);

    return response;
  } catch (error) {
    console.warn(`Sign-in failed: POST /${path}: ${error instanceof Error ? error.message : String(error)}`);

    return NextResponse.json({ statusCode: 502, message: 'The API is unavailable' }, { status: 502 });
  }
};

/**
 * The signed-in user of the current request, for server components; null without a session or when the API refuses it
 *
 * @returns {Promise<IUser | null>}
 */
export const getCurrentUser = async (): Promise<IUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return null;
  }

  try {
    const response = await fetch(apiURL('auth/me'), { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });

    return response.ok ? ((await response.json()) as IUser) : null;
  } catch {
    return null;
  }
};
