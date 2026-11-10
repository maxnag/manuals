/**
 * Storage key of the uploaded file of a document: one directory per workspace
 *
 * @param {string} workspaceId
 * @param {string} documentId
 *
 * @returns {string}
 */
export const documentStorageKey = (workspaceId: string, documentId: string): string => `${workspaceId}/${documentId}.pdf`;
