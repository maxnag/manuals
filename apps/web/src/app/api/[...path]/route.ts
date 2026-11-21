import { type NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';

import { APIErrorCodeEnum, LOG_REQUEST_ID_KEY, REQUEST_ID_HEADER } from '@manuals/shared';

import {
  BFF_FORWARDED_REQUEST_HEADERS,
  BFF_FORWARDED_RESPONSE_HEADERS,
  BFF_MAX_PATH_SEGMENTS,
  BFF_METHODS_WITH_BODY,
  BFF_RESOURCES,
  SESSION_COOKIE_NAME
} from '../../../constants';
import { apiURL } from '../../../server/api';
import { logger } from '../../../server/logger';
import { clearSessionCookie } from '../../../server/session-cookie';

/**
 * One path segment: a resource name or a UUID; anything else (dots, slashes, encoded characters) is refused
 */
const PATH_SEGMENT = /^[\w-]+$/;

/**
 * A request as the BFF forwards it
 */
interface IForwardedRequest {
  /**
   * URL of the request to the BFF
   *
   * @var {string}
   */
  readonly url: string;

  /**
   * HTTP method
   *
   * @var {string}
   */
  readonly method: string;

  /**
   * Headers of the incoming request
   *
   * @var {Headers}
   */
  readonly headers: Headers;

  /**
   * Raw body; undefined for methods without one
   *
   * @var {ArrayBuffer | undefined}
   */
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
 * @param {APIErrorCodeEnum} code
 *
 * @returns {NextResponse}
 */
const errorResponse = (status: number, message: string, code?: APIErrorCodeEnum): NextResponse =>
  NextResponse.json({ statusCode: status, ...(code && { code }), message }, { status });

/**
 * Backend-for-frontend: forwards a browser call to the API, adding the token from the httpOnly cookie, so the token
 * never reaches browser JavaScript. Without a cookie the call is refused here; when the API rejects the token
 * (expired, signed with another secret, account gone) its 401 is passed on and the cookie is removed.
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

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    return errorResponse(401, 'Sign in first', APIErrorCodeEnum.INVALID_SESSION);
  }

  const headers = new Headers();

  for (const name of BFF_FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);

    if (value) {
      headers.set(name, value);
    }
  }

  const requestId = randomUUID();
  const apiPath = `/${path.join('/')}`;
  const startedAt = Date.now();

  headers.set(REQUEST_ID_HEADER, requestId);

  const forwarded: IForwardedRequest = {
    url: `${apiURL(path.join('/'))}${request.nextUrl.search}`,
    method: request.method,
    headers,
    body: BFF_METHODS_WITH_BODY.has(request.method) ? await request.arrayBuffer() : undefined
  };

  try {
    const upstream = await forward(forwarded, token);
    const response = new NextResponse(upstream.body, { status: upstream.status });

    logger.info({
      message: 'API call',
      method: request.method,
      path: apiPath,
      status: upstream.status,
      duration_ms: Date.now() - startedAt,
      [LOG_REQUEST_ID_KEY]: requestId
    });

    for (const name of BFF_FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);

      if (value) {
        response.headers.set(name, value);
      }
    }

    if (upstream.status === 401) {
      clearSessionCookie(response);
    }

    return response;
  } catch (error) {
    logger.warn({
      message: 'API call failed',
      method: request.method,
      path: apiPath,
      reason: error instanceof Error ? error.message : String(error),
      [LOG_REQUEST_ID_KEY]: requestId
    });

    return errorResponse(502, 'The API is unavailable');
  }
};

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
