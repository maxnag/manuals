/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { config, proxy } from './proxy';

const DAY = 86_400;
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

    it.each(['/login', '/register'])('opens %s', async path => {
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

    it.each(['/login', '/register'])('sends %s home: the user is already signed in', async path => {
      const response = await proxy(visit(path, tokenAged(1)));

      expect(response.headers.get('location')).toBe('http://localhost/');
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
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      const response = await proxy(visit('/', tokenAged(16)));

      expect(response.headers.get('location')).toBeNull();
      expect(response.cookies.get('manuals_session')).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith('Session was not renewed: fetch failed');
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
  });
});
