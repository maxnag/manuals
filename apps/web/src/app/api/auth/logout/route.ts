import { NextResponse } from 'next/server';

import { clearSessionCookie } from '../../../../server/session-cookie';

/**
 * Signs out by removing the session cookie. The token itself stays valid until it expires: it is stateless and
 * the browser no longer has it
 *
 * @returns {NextResponse}
 */
export const POST = (): NextResponse => {
  const response = new NextResponse(null, { status: 204 });

  clearSessionCookie(response);

  return response;
};
