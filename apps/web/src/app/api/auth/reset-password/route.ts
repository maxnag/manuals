import type { NextRequest, NextResponse } from 'next/server';

import { handleSignIn } from '../../../../server/sign-in-handler';

/**
 * Sets a new password by a reset link and signs in: the API's token goes into the httpOnly cookie
 *
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const POST = (request: NextRequest): Promise<NextResponse> => handleSignIn('auth/reset-password', request);
