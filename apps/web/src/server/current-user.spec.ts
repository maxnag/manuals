/**
 * @jest-environment node
 */
import { cookies } from 'next/headers';
import { NextRequest } from 'next/server';

import { getCurrentUser } from './current-user';

jest.mock('next/headers', () => ({ cookies: jest.fn() }));

const USER = { id: 'user-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', workspace_id: 'workspace-1' };

/**
 * Makes next/headers return a cookie store holding the given session cookie
 *
 * @param {string | undefined} token
 *
 * @returns {void}
 */
const useRequestCookie = (token: string | undefined): void => {
  const store = new NextRequest('http://localhost/', { headers: token ? { cookie: `manuals_session=${token}` } : {} }).cookies;

  jest.mocked(cookies).mockResolvedValue(store as unknown as Awaited<ReturnType<typeof cookies>>);
};

describe('getCurrentUser (unit)', () => {
  beforeEach(() => {
    process.env['API_URL'] = 'http://api.test';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['API_URL'];
  });

  it('reads the user with the cookie token', async () => {
    useRequestCookie('token-1');
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(USER));

    await expect(getCurrentUser()).resolves.toEqual(USER);
    expect(fetchSpy).toHaveBeenCalledWith(
      'http://api.test/api/auth/me',
      expect.objectContaining({ headers: { authorization: 'Bearer token-1' } })
    );
  });

  it('gives null without a cookie, and does not call the API', async () => {
    useRequestCookie(undefined);
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    await expect(getCurrentUser()).resolves.toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('gives null when the API refuses the token or is down', async () => {
    useRequestCookie('token-1');
    jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ statusCode: 401 }, { status: 401 }))
      .mockRejectedValueOnce(new TypeError('fetch failed'));

    await expect(getCurrentUser()).resolves.toBeNull();
    await expect(getCurrentUser()).resolves.toBeNull();
  });
});
