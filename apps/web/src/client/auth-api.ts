import type { ILoginRequest, IRegisterRequest, IUser } from '@manuals/shared';

import { postJSON } from './post-json';
import { request } from './request';

/**
 * Signs in; the BFF keeps the session token in an httpOnly cookie
 *
 * @param {ILoginRequest} body
 *
 * @throws {RequestError} If the credentials are refused
 *
 * @returns {Promise<IUser>}
 */
export const login = async (body: ILoginRequest): Promise<IUser> => postJSON<IUser>('auth/login', body);

/**
 * Creates an account and signs in with it
 *
 * @param {IRegisterRequest} body
 *
 * @throws {RequestError} If the API refuses, e.g. 409 when the email already has an account
 *
 * @returns {Promise<IUser>}
 */
export const register = async (body: IRegisterRequest): Promise<IUser> => postJSON<IUser>('auth/register', body);

/**
 * Signs out: the BFF removes the session cookie
 *
 * @throws {RequestError} If the BFF fails
 *
 * @returns {Promise<void>}
 */
export const logout = async (): Promise<void> => request<void>('auth/logout', { method: 'POST' });
