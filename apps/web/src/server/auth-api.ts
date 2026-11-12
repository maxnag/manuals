import 'server-only';

import { type IAuthResponse, type IUser, REQUEST_ID_HEADER } from '@manuals/shared';

import { apiURL } from './api';

/**
 * Exchanges a valid token for a new one with the full lifetime
 *
 * @param {string} token
 * @param {string} requestId
 *
 * @throws {Error} If the API is unreachable or fails
 *
 * @returns {Promise<IAuthResponse | null>} null when the API refuses the token (expired, forged, account gone)
 */
export const refreshSession = async (token: string, requestId: string): Promise<IAuthResponse | null> => {
  const response = await fetch(apiURL('auth/refresh'), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, [REQUEST_ID_HEADER]: requestId },
    cache: 'no-store'
  });

  if (response.status === 401) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`POST /api/auth/refresh failed with status ${response.status}`);
  }

  return (await response.json()) as IAuthResponse;
};

/**
 * The user a token belongs to
 *
 * @param {string} token
 *
 * @returns {Promise<IUser | null>} null when the API refuses the token or cannot be reached
 */
export const readUser = async (token: string): Promise<IUser | null> => {
  try {
    const response = await fetch(apiURL('auth/me'), { headers: { authorization: `Bearer ${token}` }, cache: 'no-store' });

    return response.ok ? ((await response.json()) as IUser) : null;
  } catch {
    return null;
  }
};
