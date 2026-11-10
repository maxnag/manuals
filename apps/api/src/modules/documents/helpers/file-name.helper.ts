import path from 'node:path';

import { DOCUMENT_SOURCE_FILE_MAX_LENGTH } from '../../../constants';

/**
 * Name an upload is stored and cited under: the client-supplied name without any path or control characters
 *
 * @param {string} originalName
 *
 * @returns {string}
 */
export const uploadFileName = (originalName: string): string => {
  const name = path
    .basename(originalName.replaceAll('\\', '/'))
    .replaceAll(/\p{Cc}/gu, '')
    .trim();

  return (name || 'manual.pdf').slice(-DOCUMENT_SOURCE_FILE_MAX_LENGTH);
};
