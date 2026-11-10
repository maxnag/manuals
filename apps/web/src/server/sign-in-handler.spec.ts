/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { handleSignIn } from './sign-in-handler';

const USER = { id: 'user-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', workspace_id: 'workspace-1' };
const SESSION = { token: 'token-1', expires_at: '2030-01-02T03:04:05.000Z', user: USER };
const BODY = '{"email":"jane@example.com","password":"p"}';

/**
 * Sign-in request as the browser sends it to the BFF
 *
 * @returns {NextRequest}
 */
const browserRequest = (): NextRequest => new NextRequest('http://localhost/api/auth/login', { method: 'POST', body: BODY });

describe('handleSignIn (unit)', () => {
  beforeEach(() => {
    process.env['API_URL'] = 'http://api.test';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['API_URL'];
  });

  it('keeps the token in the cookie and gives the browser only the user', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION, { status: 201 }));

    const response = await handleSignIn('auth/register', browserRequest());

    expect(fetchSpy).toHaveBeenCalledWith('http://api.test/api/auth/register', expect.objectContaining({ method: 'POST', body: BODY }));
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual(USER);
    expect(response.cookies.get('manuals_session')).toEqual(expect.objectContaining({ value: 'token-1', httpOnly: true }));
  });

  it('passes API errors through with their status and body, without a cookie', async () => {
    const error = { statusCode: 401, code: 'invalid_credentials', message: 'Invalid email or password' };

    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(error, { status: 401 }));

    const response = await handleSignIn('auth/login', browserRequest());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual(error);
    expect(response.cookies.get('manuals_session')).toBeUndefined();
  });

  it('answers 502 when the API cannot be reached', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    const response = await handleSignIn('auth/login', browserRequest());

    expect(response.status).toBe(502);
    expect(warnSpy).toHaveBeenCalledWith('Sign-in failed: POST /auth/login: fetch failed');
  });
});
