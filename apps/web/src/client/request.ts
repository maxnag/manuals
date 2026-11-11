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
}

/**
 * Human-readable message of a failed response
 *
 * @param {Response} response
 *
 * @returns {Promise<string>}
 */
const readErrorMessage = async (response: Response): Promise<string> => {
  try {
    const { message } = (await response.json()) as IErrorBody;

    if (Array.isArray(message)) {
      return message.join('; ');
    }

    return typeof message === 'string' ? message : response.statusText;
  } catch {
    return response.statusText;
  }
};

/**
 * Calls the API through the BFF: the browser never sees the session token, the cookie travels by itself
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
  const response = await fetch(`/api/${path}`, init);

  if (!response.ok) {
    throw new RequestError(response.status, await readErrorMessage(response));
  }

  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
};
