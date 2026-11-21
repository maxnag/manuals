/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { LOG_REQUEST_ID_KEY } from '@manuals/shared';

import { logger } from '../../../server/logger';
import { DELETE, GET, PATCH, POST, PUT } from './route';

jest.mock('../../../server/logger', () => ({ logger: { info: () => undefined, warn: () => undefined } }));

const API = 'http://api.test/api';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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
 * Fake API: every call is answered by the handler
 *
 * @param {(url: string, init: RequestInit) => Response} answer
 *
 * @returns {jest.SpiedFunction<typeof fetch>}
 */
const fakeAPI = (answer: (url: string, init: RequestInit) => Response): jest.SpiedFunction<typeof fetch> =>
  jest.spyOn(globalThis, 'fetch').mockImplementation((input, init = {}) => {
    const url = urlOf(input);

    return Promise.resolve(answer(url, init));
  });

/**
 * Request id the BFF sent with the n-th call to the API
 *
 * @param {jest.SpiedFunction<typeof fetch>} fetchSpy
 * @param {number} call
 *
 * @returns {string | null}
 */
const sentRequestId = (fetchSpy: jest.SpiedFunction<typeof fetch>, call = 0): string | null =>
  new Headers(fetchSpy.mock.calls[call]?.[1]?.headers).get('x-request-id');

/**
 * Calls the fake API received
 *
 * @param {jest.SpiedFunction<typeof fetch>} fetchSpy
 *
 * @returns {Array<[string, RequestInit]>}
 */
const apiCalls = (fetchSpy: jest.SpiedFunction<typeof fetch>): [string, RequestInit][] =>
  fetchSpy.mock.calls.map(([input, init]) => [urlOf(input), init ?? {}] as [string, RequestInit]);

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
      ['a path deeper than an item of a nested collection', ['settings', 'providers', 'openai', 'x']],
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
      ['categories', ['categories']],
      ['the settings', ['settings', 'providers']],
      ['the key of one provider', ['settings', 'providers', 'openai']]
    ])('forwards %s', async (_name, path) => {
      const fetchSpy = fakeAPI(() => Response.json([]));

      const response = await GET(browserRequest('/api/x', { cookie: 'manuals_session=token' }), context(...path));

      expect(response.status).toBe(200);
      expect(apiCalls(fetchSpy)[0]?.[0]).toBe(`${API}/${path.join('/')}`);
    });
  });

  describe('forwarding', () => {
    it('sends the cookie token as a bearer token, the query string, the content type and its own request id, and nothing else', async () => {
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
      expect(headers.get('x-request-id')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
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

    it('forwards the body of a PUT: a stored API key reaches the API', async () => {
      const fetchSpy = fakeAPI(() => Response.json({ providers: [], server_fallback: false }));

      await PUT(
        browserRequest('/api/settings/providers/openai', {
          method: 'PUT',
          cookie: 'manuals_session=token',
          headers: { 'content-type': 'application/json' },
          body: '{"chat_model_id":3}'
        }),
        context('settings', 'providers', 'openai')
      );

      const [[url, init]] = apiCalls(fetchSpy) as [[string, RequestInit]];

      expect(url).toBe(`${API}/settings/providers/openai`);
      expect(init.method).toBe('PUT');
      expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"chat_model_id":3}');
    });

    it('forwards the body of a PATCH: new categories of a manual reach the API', async () => {
      const fetchSpy = fakeAPI(() => Response.json({ id: '1', categories: ['oven'] }));

      const response = await PATCH(
        browserRequest('/api/documents/1', {
          method: 'PATCH',
          cookie: 'manuals_session=token',
          headers: { 'content-type': 'application/json' },
          body: '{"categories":["oven"]}'
        }),
        context('documents', '1')
      );

      const [[url, init]] = apiCalls(fetchSpy) as [[string, RequestInit]];

      expect(url).toBe(`${API}/documents/1`);
      expect(init.method).toBe('PATCH');
      expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"categories":["oven"]}');
      expect(response.status).toBe(200);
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

  describe('document file', () => {
    const DOCUMENT_ID = '3f2b8c1e-0000-4000-8000-000000000000';
    const FILE_HEADERS = {
      'content-type': 'application/pdf',
      'content-range': 'bytes 0-7/1208',
      'accept-ranges': 'bytes',
      etag: '"9f86d081"',
      'cache-control': 'private, no-cache',
      'content-disposition': `inline; filename="oven.pdf"; filename*=UTF-8''oven.pdf`,
      'x-content-type-options': 'nosniff',
      'content-security-policy': 'sandbox'
    };

    it('forwards the byte range and the conditional headers of the viewer to the file of a document', async () => {
      const fetchSpy = fakeAPI(() => new Response('%PDF-1.4', { status: 206, headers: FILE_HEADERS }));

      await GET(
        browserRequest(`/api/documents/${DOCUMENT_ID}/file`, {
          cookie: 'manuals_session=token',
          headers: {
            range: 'bytes=0-7',
            'if-range': '"9f86d081"',
            'if-none-match': '"old"',
            'accept-encoding': 'gzip',
            origin: 'http://evil.test'
          }
        }),
        context('documents', DOCUMENT_ID, 'file')
      );

      const [[url, init]] = apiCalls(fetchSpy) as [[string, RequestInit]];
      const headers = new Headers(init.headers);

      expect(url).toBe(`${API}/documents/${DOCUMENT_ID}/file`);
      expect(headers.get('range')).toBe('bytes=0-7');
      expect(headers.get('if-range')).toBe('"9f86d081"');
      expect(headers.get('if-none-match')).toBe('"old"');
      expect(headers.get('accept-encoding')).toBeNull();
      expect(headers.get('origin')).toBeNull();
    });

    it('passes a part of the file on with 206, the headers of the file and the bytes as they are', async () => {
      const bytes = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x0a, 0x80]);

      fakeAPI(() => new Response(bytes, { status: 206, headers: FILE_HEADERS }));

      const response = await GET(
        browserRequest(`/api/documents/${DOCUMENT_ID}/file`, { cookie: 'manuals_session=token', headers: { range: 'bytes=0-7' } }),
        context('documents', DOCUMENT_ID, 'file')
      );

      expect(response.status).toBe(206);
      expect(Object.fromEntries(Object.keys(FILE_HEADERS).map(name => [name, response.headers.get(name)]))).toEqual(FILE_HEADERS);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    });

    it('passes 304 on without a body and with the version of the file', async () => {
      fakeAPI(() => new Response(null, { status: 304, headers: { etag: '"9f86d081"', 'cache-control': 'private, no-cache' } }));

      const response = await GET(
        browserRequest(`/api/documents/${DOCUMENT_ID}/file`, {
          cookie: 'manuals_session=token',
          headers: { 'if-none-match': '"9f86d081"' }
        }),
        context('documents', DOCUMENT_ID, 'file')
      );

      expect(response.status).toBe(304);
      expect(response.headers.get('etag')).toBe('"9f86d081"');
      expect(response.body).toBeNull();
    });

    it('passes 416 on with the size of the file', async () => {
      fakeAPI(() => new Response(null, { status: 416, headers: { 'content-range': 'bytes */1208' } }));

      const response = await GET(
        browserRequest(`/api/documents/${DOCUMENT_ID}/file`, { cookie: 'manuals_session=token', headers: { range: 'bytes=5000-' } }),
        context('documents', DOCUMENT_ID, 'file')
      );

      expect(response.status).toBe(416);
      expect(response.headers.get('content-range')).toBe('bytes */1208');
    });

    it('keeps the download query and gives the browser no header the API did not mean for it', async () => {
      const fetchSpy = fakeAPI(
        () =>
          new Response('%PDF', {
            status: 200,
            headers: { ...FILE_HEADERS, 'set-cookie': 'leak=1', server: 'nest', 'x-powered-by': 'Express' }
          })
      );

      const response = await GET(
        browserRequest(`/api/documents/${DOCUMENT_ID}/file?download=1`, { cookie: 'manuals_session=token' }),
        context('documents', DOCUMENT_ID, 'file')
      );

      expect(apiCalls(fetchSpy)[0]?.[0]).toBe(`${API}/documents/${DOCUMENT_ID}/file?download=1`);
      expect(response.headers.get('set-cookie')).toBeNull();
      expect(response.headers.get('server')).toBeNull();
      expect(response.headers.get('x-powered-by')).toBeNull();
    });
  });

  describe('session', () => {
    it('keeps the existing session: no new cookie', async () => {
      const fetchSpy = fakeAPI(() => Response.json([]));

      const response = await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(response.cookies.get('manuals_session')).toBeUndefined();
    });
  });

  describe('without a valid session', () => {
    it('refuses a call without a cookie with 401 invalid_session, without calling the API', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch');

      const response = await GET(browserRequest('/api/documents'), context('documents'));

      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ statusCode: 401, code: 'invalid_session', message: 'Sign in first' });
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('passes the API 401 on and removes the cookie', async () => {
      fakeAPI(() => Response.json({ statusCode: 401, code: 'invalid_session' }, { status: 401 }));

      const response = await GET(browserRequest('/api/documents', { cookie: 'manuals_session=revoked' }), context('documents'));

      expect(response.status).toBe(401);
      expect(response.cookies.get('manuals_session')?.value).toBe('');
    });
  });

  describe('API unavailable', () => {
    it('answers 502 when the API cannot be reached', async () => {
      jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
      const warnSpy = jest.spyOn(logger, 'warn');

      const response = await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));

      expect(response.status).toBe(502);
      await expect(response.json()).resolves.toEqual({ statusCode: 502, message: 'The API is unavailable' });
      expect(warnSpy).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'API call failed', method: 'GET', path: '/documents', reason: 'fetch failed' })
      );
    });

    it('logs the failed call under the request id it sent to the API', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
      const warnSpy = jest.spyOn(logger, 'warn');

      await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));

      expect(sentRequestId(fetchSpy)).toMatch(UUID);
      expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ [LOG_REQUEST_ID_KEY]: sentRequestId(fetchSpy) }));
    });
  });

  describe('logging', () => {
    it('logs one line per call under the request id it sent to the API: method, path, status, duration; no query, token or body', async () => {
      const fetchSpy = fakeAPI(() => Response.json({ answer: 'ok' }));
      const infoSpy = jest.spyOn(logger, 'info');

      await POST(
        browserRequest('/api/chat?category=oven', {
          method: 'POST',
          cookie: 'manuals_session=secret-token',
          headers: { 'content-type': 'application/json' },
          body: '{"question":"What does E-5 mean?"}'
        }),
        context('chat')
      );

      expect(infoSpy).toHaveBeenCalledTimes(1);
      expect(infoSpy).toHaveBeenCalledWith({
        message: 'API call',
        method: 'POST',
        path: '/chat',
        status: 200,
        duration_ms: expect.any(Number) as number,
        [LOG_REQUEST_ID_KEY]: sentRequestId(fetchSpy)
      });
      expect(JSON.stringify(infoSpy.mock.calls)).not.toMatch(/secret-token|E-5|category/);
    });

    it('logs the status the API answered, an error included', async () => {
      fakeAPI(() => Response.json({ statusCode: 409 }, { status: 409 }));
      const infoSpy = jest.spyOn(logger, 'info');

      await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));

      expect(infoSpy).toHaveBeenCalledWith(expect.objectContaining({ message: 'API call', status: 409 }));
    });

    it('gives every call its own request id', async () => {
      const fetchSpy = fakeAPI(() => Response.json([]));

      await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));
      await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));

      expect(sentRequestId(fetchSpy, 0)).toMatch(UUID);
      expect(sentRequestId(fetchSpy, 1)).toMatch(UUID);
      expect(sentRequestId(fetchSpy, 0)).not.toBe(sentRequestId(fetchSpy, 1));
    });

    it('returns the request id of the API to the browser', async () => {
      fakeAPI(() => Response.json([], { headers: { 'x-request-id': '3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81' } }));

      const response = await GET(browserRequest('/api/documents', { cookie: 'manuals_session=token' }), context('documents'));

      expect(response.headers.get('x-request-id')).toBe('3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81');
    });
  });
});
