import type { NextResponse } from 'next/server';
import 'server-only';

import type { ISessionResponse } from '@manuals/shared';

import { SESSION_COOKIE_NAME } from '../constants';
import { apiURL } from './api';

/**
 * Opens a new anonymous session: a fresh, empty workspace
 *
 * @throws {Error} If the API is unreachable or refuses
 *
 * @returns {Promise<ISessionResponse>}
 */
export const createSession = async (): Promise<ISessionResponse> => {
  const response = await fetch(apiURL('sessions'), { method: 'POST', cache: 'no-store' });

  if (!response.ok) {
    throw new Error(`POST /api/sessions failed with status ${response.status}`);
  }

  return (await response.json()) as ISessionResponse;
};

/**
 * Stores the session token in a cookie on the response: httpOnly so scripts (and XSS) cannot read it,
 * SameSite=Lax against CSRF, expiring together with the token
 *
 * @param {NextResponse} response
 * @param {ISessionResponse} session
 *
 * @returns {void}
 */
export const setSessionCookie = (response: NextResponse, session: ISessionResponse): void => {
  response.cookies.set(SESSION_COOKIE_NAME, session.token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: new Date(session.expires_at)
  });
};
