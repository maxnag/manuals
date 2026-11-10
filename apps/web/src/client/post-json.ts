import { request } from './request';

/**
 * Sends a JSON body to the BFF with POST
 *
 * @template T
 *
 * @param {string} path Route without the /api prefix, e.g. "chat"
 * @param {unknown} body
 *
 * @throws {RequestError} If the response status is not 2xx
 *
 * @returns {Promise<T>}
 */
export const postJSON = async <T>(path: string, body: unknown): Promise<T> =>
  request<T>(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
