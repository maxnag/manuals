/**
 * @jest-environment node
 */
import { apiURL } from './api';

describe('apiURL (unit)', () => {
  afterEach(() => {
    delete process.env['API_URL'];
  });

  it('builds the URL from API_URL and the /api prefix', () => {
    process.env['API_URL'] = 'http://api.test';

    expect(apiURL('documents/1')).toBe('http://api.test/api/documents/1');
  });

  it('falls back to the local API port when API_URL is not set', () => {
    delete process.env['API_URL'];

    expect(apiURL('auth/me')).toBe('http://localhost:3001/api/auth/me');
  });
});
