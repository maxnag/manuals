import { login, logout, register, requestPasswordReset, resetPassword } from './auth-api';
import { request } from './request';
import { RequestError } from './request-error';

jest.mock('./request');

const USER = { id: 'user-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', workspace_id: 'workspace-1' };

describe('client auth-api (unit)', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('login posts the credentials as JSON to auth/login and returns the user', async () => {
    jest.mocked(request).mockResolvedValue(USER);

    await expect(login({ email: 'jane@example.com', password: 'p' })).resolves.toEqual(USER);
    expect(request).toHaveBeenCalledWith('auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"email":"jane@example.com","password":"p"}'
    });
  });

  it('register posts the new account to auth/register', async () => {
    const body = { email: 'jane@example.com', password: 'correct horse', first_name: 'Jane', last_name: 'Doe' };

    jest.mocked(request).mockResolvedValue(USER);

    await expect(register(body)).resolves.toEqual(USER);
    expect(request).toHaveBeenCalledWith('auth/register', expect.objectContaining({ method: 'POST', body: JSON.stringify(body) }));
  });

  it('logout posts to auth/logout without a body', async () => {
    jest.mocked(request).mockResolvedValue(undefined);

    await expect(logout()).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith('auth/logout', { method: 'POST' });
  });

  it('requestPasswordReset posts the email to auth/forgot-password and gives nothing back', async () => {
    jest.mocked(request).mockResolvedValue(undefined);

    await expect(requestPasswordReset({ email: 'jane@example.com' })).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith('auth/forgot-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"email":"jane@example.com"}'
    });
  });

  it('resetPassword posts the token and the new password to auth/reset-password and returns the user', async () => {
    jest.mocked(request).mockResolvedValue(USER);

    await expect(resetPassword({ token: 'reset-token', password: 'a new password' })).resolves.toEqual(USER);
    expect(request).toHaveBeenCalledWith(
      'auth/reset-password',
      expect.objectContaining({ method: 'POST', body: '{"token":"reset-token","password":"a new password"}' })
    );
  });

  it('passes a refusal on with its status', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(401, 'Invalid email or password'));

    await expect(login({ email: 'jane@example.com', password: 'wrong' })).rejects.toEqual(expect.objectContaining({ status: 401 }));
  });
});
