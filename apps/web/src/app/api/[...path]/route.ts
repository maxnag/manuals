import { type NextRequest, NextResponse } from 'next/server';

import type { ISessionResponse } from '@manuals/shared';

import {
  BFF_FORWARDED_REQUEST_HEADERS,
  BFF_FORWARDED_RESPONSE_HEADERS,
  BFF_MAX_PATH_SEGMENTS,
  BFF_RESOURCES,
  SESSION_COOKIE_NAME
} from '../../../constants';
import { apiURL } from '../../../server/api';
import { createSession, setSessionCookie } from '../../../server/session';

/**
 * One path segment: a resource name or a UUID; anything else (dots, slashes, encoded characters) is refused
 */
const PATH_SEGMENT = /^[\w-]+$/;

/**
 * A request as the BFF forwards it: the body is read once, so a retry can send it again
 */
interface IForwardedRequest {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body: ArrayBuffer | undefined;
}

/**
 * Whether the browser may reach this API path through the BFF
 *
 * @param {string[]} path
 *
 * @returns {boolean}
 */
const isAllowedPath = (path: readonly string[]): boolean =>
  path.length > 0 &&
  path.length <= BFF_MAX_PATH_SEGMENTS &&
  BFF_RESOURCES.has(path[0] ?? '') &&
  path.every(segment => PATH_SEGMENT.test(segment));

/**
 * Sends the request to the API with the session token as a bearer token
 *
 * @param {IForwardedRequest} request
 * @param {string} token
 *
 * @returns {Promise<Response>}
 */
const forward = (request: IForwardedRequest, token: string): Promise<Response> => {
  const headers = new Headers(request.headers);

  headers.set('authorization', `Bearer ${token}`);

  return fetch(request.url, { method: request.method, headers, body: request.body, cache: 'no-store' });
};

/**
 * JSON error in the shape NestJS uses, so the browser handles BFF and API errors alike
 *
 * @param {number} status
 * @param {string} message
 *
 * @returns {NextResponse}
 */
const errorResponse = (status: number, message: string): NextResponse => NextResponse.json({ statusCode: status, message }, { status });

/**
 * Backend-for-frontend: forwards a browser call to the API, adding the token from the httpOnly cookie, so the token
 * never reaches browser JavaScript. Without a cookie, or when the API rejects the token (expired, or signed with
 * another secret), a new session is opened and the call is repeated once.
 *
 * @param {NextRequest} request
 * @param {RouteContext<'/api/[...path]'>} context
 *
 * @returns {Promise<NextResponse>}
 */
const handle = async (request: NextRequest, context: RouteContext<'/api/[...path]'>): Promise<NextResponse> => {
  const { path } = await context.params;

  if (!isAllowedPath(path)) {
    return errorResponse(404, 'Not found');
  }

  const headers = new Headers();

  for (const name of BFF_FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);

    if (value) {
      headers.set(name, value);
    }
  }

  const forwarded: IForwardedRequest = {
    url: `${apiURL(path.join('/'))}${request.nextUrl.search}`,
    method: request.method,
    headers,
    body: request.method === 'POST' ? await request.arrayBuffer() : undefined
  };

  try {
    const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
    let session: ISessionResponse | undefined = token ? undefined : await createSession();
    let upstream = await forward(forwarded, token ?? session?.token ?? '');

    if (upstream.status === 401 && !session) {
      session = await createSession();
      upstream = await forward(forwarded, session.token);
    }

    const response = new NextResponse(upstream.body, { status: upstream.status });

    for (const name of BFF_FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);

      if (value) {
        response.headers.set(name, value);
      }
    }

    if (session) {
      setSessionCookie(response, session);
    }

    return response;
  } catch (error) {
    console.warn(`API call failed: ${request.method} /${path.join('/')}: ${error instanceof Error ? error.message : String(error)}`);

    return errorResponse(502, 'The API is unavailable');
  }
};

export { handle as GET, handle as POST, handle as DELETE };
