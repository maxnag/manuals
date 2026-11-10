import type { NextRequest, NextResponse } from 'next/server';

import { signInThroughAPI } from '../../../../server/session';

/**
 * Registers and signs in: the API's token goes into the httpOnly cookie, the browser gets only the user
 *
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const POST = (request: NextRequest): Promise<NextResponse> => signInThroughAPI('auth/register', request);
