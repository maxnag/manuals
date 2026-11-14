import { type NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import 'server-only';

import { type IAuthResponse, LOG_REQUEST_ID_KEY, REQUEST_ID_HEADER } from '@manuals/shared';

import { apiURL } from './api';
import { logger } from './logger';
import { setSessionCookie } from './session-cookie';

/**
 * Route handler of sign-in, registration and password reset: calls the API and, on success, keeps the token in the
 * cookie and gives the browser only the user. API errors pass through with their status and body. The log line has
 * the status only: the body carries the email and the password
 *
 * @param {'auth/register' | 'auth/login' | 'auth/reset-password'} path
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const handleSignIn = async (
  path: 'auth/register' | 'auth/login' | 'auth/reset-password',
  request: NextRequest
): Promise<NextResponse> => {
  const requestId = randomUUID();

  try {
    const upstream = await fetch(apiURL(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [REQUEST_ID_HEADER]: requestId },
      body: await request.text(),
      cache: 'no-store'
    });
    const body: unknown = await upstream.json();

    logger.info({ message: 'Sign-in call', path: `/${path}`, status: upstream.status, [LOG_REQUEST_ID_KEY]: requestId });

    if (!upstream.ok) {
      return NextResponse.json(body, { status: upstream.status });
    }

    const session = body as IAuthResponse;
    const response = NextResponse.json(session.user, { status: upstream.status });

    setSessionCookie(response, session);

    return response;
  } catch (error) {
    logger.warn({
      message: 'Sign-in call failed',
      path: `/${path}`,
      reason: error instanceof Error ? error.message : String(error),
      [LOG_REQUEST_ID_KEY]: requestId
    });

    return NextResponse.json({ statusCode: 502, message: 'The API is unavailable' }, { status: 502 });
  }
};
