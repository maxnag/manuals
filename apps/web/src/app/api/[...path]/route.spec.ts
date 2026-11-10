/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { DELETE, GET, POST } from './route';

const API = 'http://api.test/api';
const NEW_SESSION = { token: 'new-token', workspace_id: 'workspace-2', expires_at: '2030-01-02T03:04:05.000Z' };

/**
 * Route context of the catch-all segment
 *
 * @param {string[]} path
 *
 * @returns {RouteContext<'/api/[...path]'>}
 */
const context = (...path: string[]): RouteContext<'/api/[...path]'> => ({ params: Promise.resolve({ path }) });

/**
 * What a test request sets: the browser's method, headers, body and session cookie
 */
interface IBrowserRequestInit {
  readonly method?: string;
  readonly headers?: Record<string, string>;
  readonly body?: string;
  readonly cookie?: string;
}

/**
 * Browser request to the BFF
 *
 * @param {string} url
 * @param {IBrowserRequestInit} init
 *
 * @returns {NextRequest}
 */
const browserRequest = (url: string, { method, headers = {}, body, cookie }: IBrowserRequestInit = {}): NextRequest =>
  new NextRequest(`http://localhost${url}`, { method, body, headers: cookie ? { ...headers, cookie } : headers });

/**
 * URL a fetch() call was made to
 *
 * @param {string | URL | Request} input
 *
 * @returns {string}
 */
const urlOf = (input: string | URL | Request): string => (input instanceof Request ? input.url : input.toString());

/**
 * Fake API: sessions are always opened, every other call is answered by the handler
 *
 * @param {(url: string, init: RequestInit) => Response} answer
 *
 * @returns {jest.SpiedFunction<typeof fetch>}
 */
const fakeAPI = (answer: (url: string, init: RequestInit) => Response): jest.SpiedFunction<typeof fetch> =>
  jest.spyOn(globalThis, 'fetch').mockImplementation((input, init = {}) => {
    const url = urlOf(input);

    return Promise.resolve(url === `${API}/sessions` ? Response.json(NEW_SESSION) : answer(url, init));
  });

/**
 * Calls the fake API received, sessions excluded
 *
 * @param {jest.SpiedFunction<typeof fetch>} fetchSpy
 *
 * @returns {Array<[string, RequestInit]>}
 */
const apiCalls = (fetchSpy: jest.SpiedFunction<typeof fetch>): [string, RequestInit][] =>
  fetchSpy.mock.calls
    .map(([input, init]) => [urlOf(input), init ?? {}] as [string, RequestInit])
    .filter(([url]) => url !== `${API}/sessions`);

/**
 * Authorization header of a forwarded call
 *
 * @param {RequestInit} init
 *
 * @returns {string | null}
 */
const authorization = (init: RequestInit): string | null => new Headers(init.headers).get('authorization');

describe('BFF /api/[...path] (unit)', () => {
  beforeEach(() => {
    process.env['API_URL'] = 'http://api.test';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['API_URL'];
  });

  describe('allowed paths', () => {
    it.each([
      ['sessions', ['sessions']],
      ['health', ['health']],
      ['a resource deeper than one item', ['documents', 'a', 'b']],
      ['a path traversal segment', ['documents', '..']],
      ['an encoded slash', ['documents', '..%2Fhealth']],
      ['no path at all', []]
    ])('refuses %s with 404 without calling the API', async (_name, path) => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch');

      const response = await GET(browserRequest('/api/x', { cookie: 'manuals_session=token' }), context(...path));

      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({ statusCode: 404, message: 'Not found' });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it.each([
      ['documents', ['documents']],
      ['one document', ['documents', '3f2b8c1e-0000-4000-8000-000000000000']],
      ['chat', ['chat']],
      ['categories', ['categories']]
    ])('forwards %s', async (_name, path) => {
      const fetchSpy = fakeAPI(() => Response.json([]));

      const response = await GET(browserRequest('/api/x', { cookie: 'manuals_session=token' }), context(...path));

      expect(response.status).toBe(200);
      expect(apiCalls(fetchSpy)[0]?.[0]).toBe(`${API}/${path.join('/')}`);
    });
  });

  describe('forwarding', () => {
    it('sends the cookie token as a bearer token, the query string and the content type, and nothing else', async () => {
      const fetchSpy = fakeAPI(() => Response.json([]));

      await GET(
        browserRequest('/api/documents?status=ready', {
          cookie: 'manuals_session=token; other=1',
          headers: { 'content-type': 'application/json', 'x-request-id': 'browser-chosen', authorization: 'Bearer forged' }
        }),
        context('documents')
      );

      const [[url, init]] = apiCalls(fetchSpy) as [[string, RequestInit]];
      const headers = new Headers(init.headers);

      expect(url).toBe(`${API}/documents?status=ready`);
      expect(headers.get('authorization')).toBe('Bearer token');
      expect(headers.get('content-type')).toBe('application/json');
      expect(headers.get('x-request-id')).toBeNull();
      expect(headers.get('cookie')).toBeNull();
    });

    it('forwards the body of a POST', async () => {
      const fetchSpy = fakeAPI(() => Response.json({ answer: 'ok' }));

      await POST(
        browserRequest('/api/chat', {
          method: 'POST',
          cookie: 'manuals_session=token',
          headers: { 'content-type': 'application/json' },
          body: '{"question":"E-5?"}'
        }),
        context('chat')
      );

      const [[, init]] = apiCalls(fetchSpy) as [[string, RequestInit]];

      expect(init.method).toBe('POST');
      expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"question":"E-5?"}');
    });

    it('sends no body with a DELETE and passes 204 through', async () => {
      const fetchSpy = fakeAPI(() => new Response(null, { status: 204 }));

      const response = await DELETE(
        browserRequest('/api/documents/1', { method: 'DELETE', cookie: 'manuals_session=token' }),
        context('documents', '1')
      );

      expect(response.status).toBe(204);
      expect(apiCalls(fetchSpy)[0]?.[1].body).toBeUndefined();
    });

    it('passes API errors through with their status and body', async () => {
      fakeAPI(() => Response.json({ statusCode: 404, message: 'Document not found' }, { status: 404 }));

      const response = await GET(browserRequest('/api/documents/1', { cookie: 'manuals_session=token' }), context('documents', '1'));

      expect(response.status).toBe(404);
      expect(response.headers.get('content-type')).toContain('application/json');
      await expect(response.json()).resolves.toEqual({ statusCode: 404, message: 'Document not found' });
    });
  });

  describe('session', () => {
    it('keeps the existing session: no new session, no new cookie', async () => {
      const fetchSpy = fakeAPI(() => Response.json([]));

      const response = await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(response.cookies.get('manuals_session')).toBeUndefined();
    });

    it('opens a session when the browser has no cookie and sets it on the response', async () => {
      const fetchSpy = fakeAPI(() => Response.json([]));

      const response = await GET(browserRequest('/api/documents'), context('documents'));

      expect(authorization(apiCalls(fetchSpy)[0]?.[1] ?? {})).toBe('Bearer new-token');
      expect(response.cookies.get('manuals_session')).toEqual(expect.objectContaining({ value: 'new-token', httpOnly: true }));
    });

    it('replaces a rejected token with a new session and repeats the call once, body included', async () => {
      const fetchSpy = fakeAPI((_url, init) =>
        authorization(init) === 'Bearer stale' ? Response.json({ statusCode: 401 }, { status: 401 }) : Response.json({ answer: 'ok' })
      );

      const response = await POST(
        browserRequest('/api/chat', { method: 'POST', cookie: 'manuals_session=stale', body: '{"question":"q"}' }),
        context('chat')
      );
      const calls = apiCalls(fetchSpy);

      expect(response.status).toBe(200);
      expect(calls.map(([, init]) => authorization(init))).toEqual(['Bearer stale', 'Bearer new-token']);
      expect(new TextDecoder().decode(calls[1]?.[1].body as ArrayBuffer)).toBe('{"question":"q"}');
      expect(response.cookies.get('manuals_session')?.value).toBe('new-token');
    });

    it('does not retry when the 401 comes for a session it has just opened', async () => {
      const fetchSpy = fakeAPI(() => Response.json({ statusCode: 401 }, { status: 401 }));

      const response = await GET(browserRequest('/api/documents'), context('documents'));

      expect(response.status).toBe(401);
      expect(apiCalls(fetchSpy)).toHaveLength(1);
    });
  });

  describe('API unavailable', () => {
    it('answers 502 when the API cannot be reached', async () => {
      jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      const response = await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));

      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({ statusCode: 502, message: 'The API is unavailable' });
      expect(warnSpy).toHaveBeenCalledWith('API call failed: GET /documents: fetch failed');
    });

    it('answers 502 when no session can be opened', async () => {
      jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 500 }));
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);

      const response = await GET(browserRequest('/api/documents'), context('documents'));

      expect(response.status).toBe(502);
    });
  });
});
