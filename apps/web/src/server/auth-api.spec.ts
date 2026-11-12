/**
 * @jest-environment node
 */
import { refreshSession } from './auth-api';

const SESSION = {
  token: 'token-1',
  expires_at: '2030-01-02T03:04:05.000Z',
  user: { id: 'user-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', workspace_id: 'workspace-1' }
};

describe('server auth-api (unit)', () => {
  beforeEach(() => {
    process.env['API_URL'] = 'http://api.test';
  });

  afterEach(() => {
    jest.restoreAllMocks();
    delete process.env['API_URL'];
  });

  describe('refreshSession', () => {
    it('exchanges the token with POST /api/auth/refresh', async () => {
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json(SESSION));

      await expect(refreshSession('old', 'req-1')).resolves.toEqual(SESSION);
      expect(fetchSpy).toHaveBeenCalledWith(
        'http://api.test/api/auth/refresh',
        expect.objectContaining({ method: 'POST', headers: { authorization: 'Bearer old', 'x-request-id': 'req-1' } })
      );
    });

    it('gives null when the API refuses the token', async () => {
      jest.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ statusCode: 401 }, { status: 401 }));

      await expect(refreshSession('old', 'req-1')).resolves.toBeNull();
    });

    it('throws when the API fails', async () => {
      jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 500 }));

      await expect(refreshSession('old', 'req-1')).rejects.toThrow('POST /api/auth/refresh failed with status 500');
    });
  });
});
