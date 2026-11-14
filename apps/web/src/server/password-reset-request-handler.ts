import { type NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import 'server-only';

import { LOG_REQUEST_ID_KEY, REQUEST_ID_HEADER } from '@manuals/shared';

import { apiURL } from './api';
import { logger } from './logger';

/**
 * Route handler of "email me a reset link": passes the email to the API. Accepted is answered with 204, since the
 * browser gets nothing back either way; API errors pass through with their status and body. The log line has the
 * status only: the body is an email address
 *
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const handlePasswordResetRequest = async (request: NextRequest): Promise<NextResponse> => {
  const requestId = randomUUID();

  try {
    const upstream = await fetch(apiURL('auth/forgot-password'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [REQUEST_ID_HEADER]: requestId },
      body: await request.text(),
      cache: 'no-store'
    });

    logger.info({ message: 'Password reset request', status: upstream.status, [LOG_REQUEST_ID_KEY]: requestId });

    if (!upstream.ok) {
      return NextResponse.json(await upstream.json(), { status: upstream.status });
    }

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    logger.warn({
      message: 'Password reset request failed',
      reason: error instanceof Error ? error.message : String(error),
      [LOG_REQUEST_ID_KEY]: requestId
    });

    return NextResponse.json({ statusCode: 502, message: 'The API is unavailable' }, { status: 502 });
  }
};
