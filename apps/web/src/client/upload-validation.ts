import { DOCUMENT_UPLOAD_MAX_BYTES } from '@manuals/shared';

import { UPLOAD_BYTES_IN_MB } from '../constants';

/**
 * Why a file cannot be uploaded; null when it can. A PDF is recognised by its type or, when the browser gives none,
 * by its extension; the API checks the content again
 *
 * @param {File} file
 *
 * @returns {string | null}
 */
export const validateUploadFile = (file: File): string | null => {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return 'Only PDF files can be uploaded';
  }

  if (file.size > DOCUMENT_UPLOAD_MAX_BYTES) {
    return `The file is larger than ${DOCUMENT_UPLOAD_MAX_BYTES / UPLOAD_BYTES_IN_MB} MB`;
  }

  return null;
};
