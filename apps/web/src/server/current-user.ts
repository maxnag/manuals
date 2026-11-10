import { cookies } from 'next/headers';
import 'server-only';

import type { IUser } from '@manuals/shared';

import { SESSION_COOKIE_NAME } from '../constants';
import { readUser } from './auth-api';

/**
 * The signed-in user of the current request, for server components; null without a session or when the API refuses it
 *
 * @returns {Promise<IUser | null>}
 */
export const getCurrentUser = async (): Promise<IUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;

  return token ? readUser(token) : null;
};
