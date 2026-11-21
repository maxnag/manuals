/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { LOG_REQUEST_ID_KEY } from '@manuals/shared';

import { config, proxy } from './proxy';
import { logger } from './server/logger';

jest.mock('./server/logger', () => ({ logger: { info: () => undefined, warn: () => undefined } }));

const DAY = 86_400;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NOW = Math.floor(Date.now() / 1000);
const RENEWED = { token: 'renewed-token', expires_at: '2030-01-02T03:04:05.000Z', user: { id: 'user-1' } };

/**
 * Unsigned token issued `ageDays` ago that lives `ttlDays`; the proxy reads its lifetime, the API checks the signature
 *
 * @param {number} ageDays
 * @param {number} ttlDays
 *
 * @returns {string}
 */
const tokenAged = (ageDays: number, ttlDays = 30): string => {
  const iat = NOW - ageDays * DAY;

  return `h.${Buffer.from(JSON.stringify({ iat, exp: iat + ttlDays * DAY })).toString('base64url')}.s`;
};

/**
 * Request id the proxy sent to the API with the renewal
 *
 * @param {jest.SpiedFunction<typeof fetch>} fetchSpy
 *
 * @returns {string | null}
 */
const sentRequestId = (fetchSpy: jest.SpiedFunction<typeof fetch>): string | null =>
  new Headers(fetchSpy.mock.calls[0]?.[1]?.headers).get('x-request-id');

/**
 * Page visit with an optional session cookie
 *
 * @param {string} path
 * @param {string | undefined} token
 *
 * @returns {NextRequest}
 */
const visit = (path: string, token?: string): NextRequest =>
  new NextRequest(`http://localhost${path}`, { headers: token ? { cookie: `manuals_session=${token}` } : {} });

describe('proxy (unit)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('without a session', () => {
    it.each(['/', '/documents'])('sends %s to the sign-in page', async path => {
      const response = await proxy(visit(path));

      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('http://localhost/login');
    });

    it.each(['/login', '/register', '/forgot-password'])('opens %s', async path => {
      const response = await proxy(visit(path));

      expect(response.headers.get('location')).toBeNull();
    });
  });

  describe('with a valid session', () => {
    it('lets a fresh token through without calling the API', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch');

      const response = await proxy(visit('/documents', tokenAged(1)));

      expect(response.headers.get('location')).toBeNull();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(response.cookies.get('manuals_session')).toBeUndefined();
    });

    it.each(['/login', '/register', '/forgot-password'])('sends %s home: the user is already signed in', async path => {
      const response = await proxy(visit(path, tokenAged(1)));

      expect(response.headers.get('location')).toBe('http://localhost/');
    });
  });

  describe('reset link page', () => {
    it.each([
      ['without a session', undefined],
      ['with a fresh session', tokenAged(1)],
      ['with a session due for renewal', tokenAged(20)],
      ['with an expired session', tokenAged(31)]
    ])('opens %s, leaving the cookie alone and without calling the API', async (_name, token) => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch');

      const response = await proxy(visit('/reset-password', token));

      expect(response.headers.get('location')).toBeNull();
      expect(response.cookies.get('manuals_session')).toBeUndefined();
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('renewal', () => {
    it('renews a token past half of its lifetime, for the browser and for this very request', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(RENEWED));
      const request = visit('/', tokenAged(16));

      const response = await proxy(request);

      expect(fetchSpy).toHaveBeenCalledWith(expect.stringMatching(/\/api\/auth\/refresh$/), expect.objectContaining({ method: 'POST' }));
      expect(response.cookies.get('manuals_session')).toEqual(expect.objectContaining({ value: 'renewed-token', httpOnly: true }));
      expect(request.cookies.get('manuals_session')?.value).toBe('renewed-token');
    });

    it('does not renew before half of the lifetime', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch');

      await proxy(visit('/', tokenAged(14)));

      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('signs out when the API refuses to renew (account gone, secret changed)', async () => {
      jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ statusCode: 401 }, { status: 401 }));

      const response = await proxy(visit('/', tokenAged(16)));

      expect(response.headers.get('location')).toBe('http://localhost/login');
      expect(response.cookies.get('manuals_session')?.value).toBe('');
    });

    it('keeps the page and the old token when the API is down', async () => {
      jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
      const warnSpy = jest.spyOn(logger, 'warn');

      const response = await proxy(visit('/', tokenAged(16)));

      expect(response.headers.get('location')).toBeNull();
      expect(response.cookies.get('manuals_session')).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ message: 'Session was not renewed', reason: 'fetch failed' }));
    });

    it('logs a renewal under the request id it sent to the API, without the token', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(RENEWED));
      const infoSpy = jest.spyOn(logger, 'info');

      await proxy(visit('/', tokenAged(16)));

      expect(sentRequestId(fetchSpy)).toMatch(UUID);
      expect(infoSpy).toHaveBeenCalledWith({ message: 'Session renewed', [LOG_REQUEST_ID_KEY]: sentRequestId(fetchSpy) });
      expect(JSON.stringify(infoSpy.mock.calls)).not.toContain('renewed-token');
    });

    it('logs a refused renewal under the request id it sent to the API', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ statusCode: 401 }, { status: 401 }));
      const infoSpy = jest.spyOn(logger, 'info');

      await proxy(visit('/', tokenAged(16)));

      expect(infoSpy).toHaveBeenCalledWith({ message: 'Session refused on renewal', [LOG_REQUEST_ID_KEY]: sentRequestId(fetchSpy) });
    });

    it('logs a failed renewal under the request id it sent to the API', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
      const warnSpy = jest.spyOn(logger, 'warn');

      await proxy(visit('/', tokenAged(16)));

      expect(sentRequestId(fetchSpy)).toMatch(UUID);
      expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ [LOG_REQUEST_ID_KEY]: sentRequestId(fetchSpy) }));
    });

    it('gives every renewal its own request id', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json(RENEWED)));

      await proxy(visit('/', tokenAged(16)));
      await proxy(visit('/', tokenAged(16)));

      const [first, second] = fetchSpy.mock.calls.map(([, init]) => new Headers(init?.headers).get('x-request-id'));

      expect(first).toMatch(UUID);
      expect(first).not.toBe(second);
    });
  });

  describe('expired or unreadable token', () => {
    it.each([
      ['an expired token', tokenAged(31)],
      ['garbage', 'garbage']
    ])('never renews %s: sends to sign-in and removes the cookie', async (_name, token) => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch');

      const response = await proxy(visit('/', token));

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(response.headers.get('location')).toBe('http://localhost/login');
      expect(response.cookies.get('manuals_session')?.value).toBe('');
    });

    it('opens the sign-in page itself and removes the cookie there too', async () => {
      const response = await proxy(visit('/login', tokenAged(31)));

      expect(response.headers.get('location')).toBeNull();
      expect(response.cookies.get('manuals_session')?.value).toBe('');
    });
  });

  it('runs on pages only, never on API calls or static assets', () => {
    const [matcher] = config.matcher;
    const pattern = new RegExp(`^${matcher}$`);

    expect(pattern.test('/')).toBe(true);
    expect(pattern.test('/documents')).toBe(true);
    expect(pattern.test('/login')).toBe(true);
    expect(pattern.test('/api/documents')).toBe(false);
    expect(pattern.test('/api/auth/login')).toBe(false);
    expect(pattern.test('/_next/static/chunk.js')).toBe(false);
    expect(pattern.test('/favicon.ico')).toBe(false);
    expect(pattern.test('/icon.svg')).toBe(false);
    expect(pattern.test('/apple-icon.png')).toBe(false);
    expect(pattern.test('/manifest.webmanifest')).toBe(false);
    expect(pattern.test('/icons/icon-512.png')).toBe(false);
    expect(pattern.test('/iconsXsvg')).toBe(true);
    expect(pattern.test('/favicon-ico')).toBe(true);
  });
});
