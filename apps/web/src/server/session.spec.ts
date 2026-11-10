/**
 * @jest-environment node
 */
import { NextResponse } from 'next/server';

import { createSession, setSessionCookie } from './session';

const SESSION = { token: 'token-1', workspace_id: 'workspace-1', expires_at: '2030-01-02T03:04:05.000Z' };

describe('session (unit)', () => {
  beforeEach(() => {
    process.env['API_URL'] = 'http://api.test';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['API_URL'];
  });

  describe('createSession', () => {
    it('opens a session with POST /api/sessions', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION));

      await expect(createSession()).resolves.toEqual(SESSION);
      expect(fetchSpy).toHaveBeenCalledWith('http://api.test/api/sessions', expect.objectContaining({ method: 'POST' }));
    });

    it('falls back to the default API URL when API_URL is not set', async () => {
      delete process.env['API_URL'];
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION));

      await createSession();

      expect(fetchSpy).toHaveBeenCalledWith('http://localhost:3001/api/sessions', expect.anything());
    });

    it('throws when the API refuses', async () => {
      jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 500 }));

      await expect(createSession()).rejects.toThrow('POST /api/sessions failed with status 500');
    });
  });

  describe('setSessionCookie', () => {
    it('stores the token in an httpOnly, SameSite=Lax cookie that expires with the token', () => {
      const response = NextResponse.next();

      setSessionCookie(response, SESSION);

      expect(response.cookies.get('manuals_session')).toEqual(
        expect.objectContaining({
          value: 'token-1',
          httpOnly: true,
          sameSite: 'lax',
          secure: false,
          path: '/',
          expires: new Date(SESSION.expires_at)
        })
      );
    });

    it('marks the cookie Secure in production', () => {
      jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: 'production' });
      const response = NextResponse.next();

      setSessionCookie(response, SESSION);

      expect(response.cookies.get('manuals_session')?.secure).toBe(true);
    });
  });
});
