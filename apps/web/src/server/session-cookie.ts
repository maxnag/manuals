import type { NextResponse } from 'next/server';
import 'server-only';

import type { IAuthResponse } from '@manuals/shared';

import { SESSION_COOKIE_NAME } from '../constants';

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
