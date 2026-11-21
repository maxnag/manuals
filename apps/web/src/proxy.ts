import { type NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';

import { LOG_REQUEST_ID_KEY } from '@manuals/shared';

import { AUTH_HOME_PATH, AUTH_LOGIN_PATH, AUTH_OPEN_PATHS, AUTH_PUBLIC_PATHS, SESSION_COOKIE_NAME } from './constants';
import { refreshSession } from './server/auth-api';
import { logger } from './server/logger';
import { clearSessionCookie, setSessionCookie } from './server/session-cookie';
import { isRefreshDue, readTokenLifetime } from './server/token-lifetime';

/**
 * Sends the browser to another page, removing the session cookie when asked
 *
 * @param {NextRequest} request
 * @param {string} path
 * @param {boolean} clearCookie
 *
 * @returns {NextResponse}
 */
const redirectTo = (request: NextRequest, path: string, clearCookie = false): NextResponse => {
  const response = NextResponse.redirect(new URL(path, request.url));

  if (clearCookie) {
    clearSessionCookie(response);
  }

  return response;
};

/**
 * Gate of every page. Without a session only the sign-in pages open; with one they redirect home. The reset link page
 * opens either way and leaves the cookie alone: the reset signs every session out anyway. A token past half
 * of its lifetime is renewed here, so an active user is never signed out, while one absent longer than the whole
 * lifetime signs in again: an expired token is never renewed. It runs on page navigation only; API calls go through
 * the BFF, which passes the API's 401 on
 *
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const proxy = async (request: NextRequest): Promise<NextResponse> => {
  if (AUTH_OPEN_PATHS.has(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  const isPublic = AUTH_PUBLIC_PATHS.has(request.nextUrl.pathname);
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return isPublic ? NextResponse.next() : redirectTo(request, AUTH_LOGIN_PATH);
  }

  const lifetime = readTokenLifetime(token);
  const nowSeconds = Date.now() / 1000;

  if (!lifetime || lifetime.exp <= nowSeconds) {
    if (isPublic) {
      const response = NextResponse.next();

      clearSessionCookie(response);

      return response;
    }

    return redirectTo(request, AUTH_LOGIN_PATH, true);
  }

  if (isPublic) {
    return redirectTo(request, AUTH_HOME_PATH);
  }

  if (!isRefreshDue(lifetime, nowSeconds)) {
    return NextResponse.next();
  }

  const requestId = randomUUID();

  try {
    const session = await refreshSession(token, requestId);

    if (!session) {
      logger.info({ message: 'Session refused on renewal', [LOG_REQUEST_ID_KEY]: requestId });

      return redirectTo(request, AUTH_LOGIN_PATH, true);
    }

    request.cookies.set(SESSION_COOKIE_NAME, session.token);

    const response = NextResponse.next({ request: { headers: request.headers } });

    setSessionCookie(response, session);
    logger.info({ message: 'Session renewed', [LOG_REQUEST_ID_KEY]: requestId });

    return response;
  } catch (error) {
    logger.warn({
      message: 'Session was not renewed',
      reason: error instanceof Error ? error.message : String(error),
      [LOG_REQUEST_ID_KEY]: requestId
    });

    return NextResponse.next();
  }
};

/**
 * Pages only: API calls go through the BFF, static assets need no session — the icons and the manifest among them:
 * a browser asks for them before signing in, and the sign-in redirect would give it a page instead of an image
 */
export const config = {
  matcher: ['/((?!api/|_next/|icons/|favicon\\.ico|icon\\.svg|apple-icon\\.png|manifest\\.webmanifest).*)']
};
