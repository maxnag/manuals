import type { NextRequest, NextResponse } from 'next/server';

import { handlePasswordResetRequest } from '../../../../server/password-reset-request-handler';

/**
 * Asks the API to email a password reset link; the answer is the same whether the email has an account or not
 *
 * @param {NextRequest} request
 *
 * @returns {Promise<NextResponse>}
 */
export const POST = (request: NextRequest): Promise<NextResponse> => handlePasswordResetRequest(request);
