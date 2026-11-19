/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { LOG_REQUEST_ID_KEY } from '@manuals/shared';

import { logger } from './logger';
import { handleSignIn } from './sign-in-handler';

jest.mock('./logger', () => ({ logger: { info: () => undefined, warn: () => undefined } }));

const USER = { id: 'user-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', workspace_id: 'workspace-1' };
const SESSION = { token: 'token-1', expires_at: '2030-01-02T03:04:05.000Z', user: USER };
const BODY = '{"email":"jane@example.com","password":"secret-password"}';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Request id the handler sent to the API
 *
 * @param {jest.SpiedFunction<typeof fetch>} fetchSpy
 *
 * @returns {string | null}
 */
const sentRequestId = (fetchSpy: jest.SpiedFunction<typeof fetch>): string | null =>
  new Headers(fetchSpy.mock.calls[0]?.[1]?.headers).get('x-request-id');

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
    const warnSpy = jest.spyOn(logger, 'warn');

    const response = await handleSignIn('auth/login', browserRequest());

    expect(response.status).toBe(502);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Sign-in call failed', path: '/auth/login', reason: 'fetch failed' })
    );
  });

  it('logs the call under the request id it sent to the API, with the status only: no email, password or token', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION, { status: 201 }));
    const infoSpy = jest.spyOn(logger, 'info');

    await handleSignIn('auth/register', browserRequest());

    expect(sentRequestId(fetchSpy)).toMatch(UUID);
    expect(infoSpy).toHaveBeenCalledWith({
      message: 'Sign-in call',
      path: '/auth/register',
      status: 201,
      [LOG_REQUEST_ID_KEY]: sentRequestId(fetchSpy)
    });
    expect(JSON.stringify(infoSpy.mock.calls)).not.toMatch(/jane@example\.com|secret-password|token-1/);
  });

  it('logs a refused sign-in with its status', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ statusCode: 401 }, { status: 401 }));
    const infoSpy = jest.spyOn(logger, 'info');

    await handleSignIn('auth/login', browserRequest());

    expect(infoSpy).toHaveBeenCalledWith(expect.objectContaining({ message: 'Sign-in call', path: '/auth/login', status: 401 }));
  });

  it('logs a failed call under the request id it sent to the API', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const warnSpy = jest.spyOn(logger, 'warn');

    await handleSignIn('auth/login', browserRequest());

    expect(sentRequestId(fetchSpy)).toMatch(UUID);
    expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ [LOG_REQUEST_ID_KEY]: sentRequestId(fetchSpy) }));
  });

  it('describes a failure that is not an Error', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue('socket hang up');
    const warnSpy = jest.spyOn(logger, 'warn');

    const response = await handleSignIn('auth/login', browserRequest());

    expect(response.status).toBe(502);
    expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ reason: 'socket hang up' }));
  });
});
