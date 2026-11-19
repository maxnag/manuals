import type { DocumentFormatEnum } from '@manuals/shared';

import { DOCUMENT_FORMAT_BY_EXTENSION } from '../constants';

/**
 * Extension of a file name with its dot, lower-cased: "Manual.PDF" → ".pdf"
 */
const EXTENSION = /\.[^.]+$/;

/**
 * Format a manual is shown as, from the extension of its file; null for a file no viewer knows
 *
 * @param {string} fileName
 *
 * @returns {DocumentFormatEnum | null}
 */
export const documentFormat = (fileName: string): DocumentFormatEnum | null => {
  const extension = EXTENSION.exec(fileName.toLowerCase())?.[0];

  return extension === undefined ? null : (DOCUMENT_FORMAT_BY_EXTENSION[extension] ?? null);
};
