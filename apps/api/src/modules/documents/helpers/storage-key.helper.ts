import { DOCUMENT_STORAGE_DEFAULT_EXTENSION } from '../../../constants';

/**
 * Storage key of the uploaded file of a document: one directory per workspace, the file named by the document id and
 * the extension of its format
 *
 * @param {string} workspaceId
 * @param {string} documentId
 * @param {string} extension Extension with its dot, as in INGEST_FORMAT_BY_EXTENSION
 *
 * @returns {string}
 */
export const documentStorageKey = (workspaceId: string, documentId: string, extension = DOCUMENT_STORAGE_DEFAULT_EXTENSION): string =>
  `${workspaceId}/${documentId}${extension}`;
