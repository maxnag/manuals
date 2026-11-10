/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

import { POST as login } from './login/route';
import { POST as logout } from './logout/route';
import { POST as register } from './register/route';

const SESSION = { token: 'token-1', expires_at: '2030-01-02T03:04:05.000Z', user: { id: 'user-1' } };

describe('BFF /api/auth/* (unit)', () => {
  beforeEach(() => {
    process.env['API_URL'] = 'http://api.test';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['API_URL'];
  });

  it.each([
    ['login', login, 'http://api.test/api/auth/login'],
    ['register', register, 'http://api.test/api/auth/register']
  ])('%s signs in through the API and sets the session cookie', async (_name, handler, url) => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION));

    const response = await handler(new NextRequest('http://localhost/api/auth/x', { method: 'POST', body: '{}' }));

    expect(fetchSpy).toHaveBeenCalledWith(url, expect.anything());
    expect(response.cookies.get('manuals_session')?.value).toBe('token-1');
  });

  it('logout removes the session cookie without calling the API', () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch');

    const response = logout();

    expect(response.status).toBe(204);
    expect(response.cookies.get('manuals_session')?.value).toBe('');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
