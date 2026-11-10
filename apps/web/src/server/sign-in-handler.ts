import { type NextRequest, NextResponse } from 'next/server';
import 'server-only';

import type { IAuthResponse } from '@manuals/shared';

import { apiURL } from './api';
import { setSessionCookie } from './session-cookie';

/**
 * Route handler of sign-in and registration: calls the API and, on success, keeps the token in the cookie and gives
 * the browser only the user. API errors pass through with their status and body
 *
 * @param {'auth/register' | 'auth/login'} path
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const handleSignIn = async (path: 'auth/register' | 'auth/login', request: NextRequest): Promise<NextResponse> => {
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
