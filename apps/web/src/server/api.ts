import 'server-only';

import { API_PATH_PREFIX, API_URL_DEFAULT } from '../constants';

/**
 * Absolute URL of an API route, e.g. apiURL('documents/1') → http://localhost:3001/api/documents/1
 *
 * @param {string} path Route without the /api prefix
 *
 * @returns {string}
 */
export const apiURL = (path: string): string => `${process.env['API_URL'] ?? API_URL_DEFAULT}${API_PATH_PREFIX}/${path}`;
