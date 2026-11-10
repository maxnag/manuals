/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { config, proxy } from './proxy';

const SESSION = { token: 'fresh-token', workspace_id: 'workspace-1', expires_at: '2030-01-02T03:04:05.000Z' };

describe('proxy (unit)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('lets a visitor with a session through without opening a new one', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    const response = await proxy(new NextRequest('http://localhost/documents', { headers: { cookie: 'manuals_session=old' } }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(response.cookies.get('manuals_session')).toBeUndefined();
  });

  it('opens a session on the first visit and sets the cookie for the browser and for this request', async () => {
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION));
    const request = new NextRequest('http://localhost/');

    const response = await proxy(request);

    expect(response.cookies.get('manuals_session')).toEqual(expect.objectContaining({ value: 'fresh-token', httpOnly: true }));
    expect(request.cookies.get('manuals_session')?.value).toBe('fresh-token');
  });

  it('still renders the page when the API is down', async () => {
    jest.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    const response = await proxy(new NextRequest('http://localhost/'));

    expect(response.status).toBe(200);
    expect(response.cookies.get('manuals_session')).toBeUndefined();
    expect(warnSpy).toHaveBeenCalledWith('Session was not created: fetch failed');
  });

  it('runs on pages only, never on API calls or static assets', () => {
    const [matcher] = config.matcher;
    const pattern = new RegExp(`^${matcher}$`);

    expect(pattern.test('/')).toBe(true);
    expect(pattern.test('/documents')).toBe(true);
    expect(pattern.test('/api/documents')).toBe(false);
    expect(pattern.test('/_next/static/chunk.js')).toBe(false);
    expect(pattern.test('/favicon.ico')).toBe(false);
  });
});
