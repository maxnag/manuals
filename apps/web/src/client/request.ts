import { APIErrorCodeEnum } from '@manuals/shared';

import { AUTH_LOGIN_PATH } from '../constants';
import { navigate } from './navigate';
import { RequestError } from './request-error';

/**
 * Error body of the API (NestJS) and of the BFF; validation errors carry a list of messages
 */
interface IErrorBody {
  /**
   * Error message; a list for validation errors
   *
   * @var {string | readonly string[]}
   */
  readonly message?: string | readonly string[];

  /**
   * Machine-readable code, e.g. "provider_key_missing"
   *
   * @var {string}
   */
  readonly code?: string;
}

/**
 * Error of a failed response: the human-readable message and the code of the API
 *
 * @param {Response} response
 *
 * @returns {Promise<RequestError>}
 */
const readError = async (response: Response): Promise<RequestError> => {
  try {
    const { message, code } = (await response.json()) as IErrorBody;
    const known = typeof code === 'string' ? code : undefined;

    if (Array.isArray(message)) {
      return new RequestError(response.status, message.join('; '), known);
    }

    return new RequestError(response.status, typeof message === 'string' ? message : response.statusText, known);
  } catch {
    return new RequestError(response.status, response.statusText);
  }
};

/**
 * Calls the API through the BFF: the browser never sees the session token, the cookie travels by itself.
 * A refused session (invalid_session: no cookie, an expired token, an account that is gone) sends the browser to
 * the sign-in page; the BFF has already removed the cookie, so the page does not bounce back. Other 401s, such as
 * a wrong password, stay on the page
 *
 * @param {string} path Route without the /api prefix, e.g. "documents"
 * @param {RequestInit} init
 *
 * @throws {RequestError} If the response status is not 2xx
 *
 * @returns {Promise<Response>} The response with its body unread: JSON for most routes, bytes for a document file
 */
export const fetchAPI = async (path: string, init?: RequestInit): Promise<Response> => {
  const response = await fetch(`/api/${path}`, init);

  if (!response.ok) {
    const error = await readError(response);

    if (error.code === APIErrorCodeEnum.INVALID_SESSION) {
      navigate(AUTH_LOGIN_PATH);
    }

    throw error;
  }

  return response;
};

/**
 * Calls a JSON route of the API through the BFF, as fetchAPI does
 *
 * @template T
 *
 * @param {string} path Route without the /api prefix, e.g. "documents"
 * @param {RequestInit} init
 *
 * @throws {RequestError} If the response status is not 2xx
 *
 * @returns {Promise<T>} Parsed JSON; undefined for 204 No Content
 */
export const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetchAPI(path, init);

  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
};
