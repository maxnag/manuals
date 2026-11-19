/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { LOG_REQUEST_ID_KEY } from '@manuals/shared';

import { logger } from './logger';
import { handlePasswordResetRequest } from './password-reset-request-handler';

jest.mock('./logger', () => ({ logger: { info: () => undefined, warn: () => undefined } }));

const EMAIL = 'jane@example.com';
const BODY = `{"email":"${EMAIL}"}`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Request as the browser sends it to the BFF
 *
 * @returns {NextRequest}
 */
const browserRequest = (): NextRequest => new NextRequest('http://localhost/api/auth/forgot-password', { method: 'POST', body: BODY });

describe('handlePasswordResetRequest (unit)', () => {
  beforeEach(() => {
    process.env['API_URL'] = 'http://api.test';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['API_URL'];
  });

  it('passes the body to the API with a request id and answers an accepted request with 204', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 202 }));

    const response = await handlePasswordResetRequest(browserRequest());

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://api.test/api/auth/forgot-password',
      expect.objectContaining({ method: 'POST', body: BODY, cache: 'no-store' })
    );
    expect(new Headers(fetchSpy.mock.calls[0]?.[1]?.headers).get('x-request-id')).toMatch(UUID);
    expect(response.status).toBe(204);
    await expect(response.text()).resolves.toBe('');
  });

  it('passes API errors through with their status and body', async () => {
    const error = { statusCode: 400, message: ['email must be an email'], error: 'Bad Request' };

    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(error, { status: 400 }));

    const response = await handlePasswordResetRequest(browserRequest());

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual(error);
  });

  it('answers 502 when the API cannot be reached, and logs the reason with the request id', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const warnSpy = jest.spyOn(logger, 'warn');

    const response = await handlePasswordResetRequest(browserRequest());

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({ statusCode: 502, message: 'The API is unavailable' });
    const [entry] = (warnSpy.mock.calls[0] ?? []) as [Record<string, unknown>?];

    expect(entry).toEqual(expect.objectContaining({ message: 'Password reset request failed', reason: 'fetch failed' }));
    expect(entry?.[LOG_REQUEST_ID_KEY]).toMatch(UUID);
  });

  it('describes a failure that is not an Error', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue('socket hang up');
    const warnSpy = jest.spyOn(logger, 'warn');

    await handlePasswordResetRequest(browserRequest());

    expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ reason: 'socket hang up' }));
  });

  it('logs the status and the request id the API got, never the email', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 202 }));
    const infoSpy = jest.spyOn(logger, 'info');

    await handlePasswordResetRequest(browserRequest());

    expect(infoSpy).toHaveBeenCalledWith({
      message: 'Password reset request',
      status: 202,
      [LOG_REQUEST_ID_KEY]: new Headers(fetchSpy.mock.calls[0]?.[1]?.headers).get('x-request-id')
    });
    expect(JSON.stringify(infoSpy.mock.calls)).not.toContain(EMAIL);
  });
});
