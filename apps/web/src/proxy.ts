import { type NextRequest, NextResponse } from 'next/server';

import { SESSION_COOKIE_NAME } from './constants';
import { createSession, setSessionCookie } from './server/session';

/**
 * Opens an anonymous session on the first page visit. It runs on page navigation, not on API calls: a page fires its
 * first API calls in parallel, and creating the session lazily there would open several workspaces at once and keep
 * only the last one. When the API is down the page still renders; the BFF retries the session on the first API call.
 *
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const proxy = async (request: NextRequest): Promise<NextResponse> => {
  if (request.cookies.has(SESSION_COOKIE_NAME)) {
    return NextResponse.next();
  }

  try {
    const session = await createSession();

    request.cookies.set(SESSION_COOKIE_NAME, session.token);

    const response = NextResponse.next({ request: { headers: request.headers } });

    setSessionCookie(response, session);

    return response;
  } catch (error) {
    console.warn(`Session was not created: ${error instanceof Error ? error.message : String(error)}`);

    return NextResponse.next();
  }
};

/**
 * Pages only: API calls go through the BFF, static assets need no session
 */
export const config = {
  matcher: ['/((?!api/|_next/|favicon.ico).*)']
};
