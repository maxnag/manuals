import type { IDocument, IDocumentUpdate, IDocumentUpload } from '@manuals/shared';

import { request } from './request';

/**
 * Manuals of the workspace, the newest first
 *
 * @throws {RequestError} If the API fails
 *
 * @returns {Promise<readonly IDocument[]>}
 */
export const listDocuments = async (): Promise<readonly IDocument[]> => request<readonly IDocument[]>('documents');

/**
 * One manual of the workspace
 *
 * @param {string} id
 *
 * @throws {RequestError} If the API fails; 404 when the manual is not in the workspace
 *
 * @returns {Promise<IDocument>}
 */
export const readDocument = async (id: string): Promise<IDocument> => request<IDocument>(`documents/${id}`);

/**
 * Uploads a PDF as multipart form data; empty optional fields are left out, so the API applies its defaults
 *
 * @param {File} file
 * @param {IDocumentUpload} fields
 *
 * @throws {RequestError} If the API refuses the file or a field
 *
 * @returns {Promise<IDocument>} The accepted document, usually still queued for processing
 */
export const uploadDocument = async (file: File, fields: IDocumentUpload): Promise<IDocument> => {
  const formData = new FormData();

  formData.append('file', file);

  for (const category of fields.categories) {
    formData.append('categories', category);
  }

  if (fields.title) {
    formData.append('title', fields.title);
  }

  if (fields.languages) {
    formData.append('languages', fields.languages);
  }

  return request<IDocument>('documents', { method: 'POST', body: formData });
};

/**
 * Changes the categories of a manual; it is not indexed again
 *
 * @param {string} id
 * @param {IDocumentUpdate} update
 *
 * @throws {RequestError} If the API refuses, e.g. while the manual is processing
 *
 * @returns {Promise<IDocument>} The manual with its new categories
 */
export const updateDocument = async (id: string, update: IDocumentUpdate): Promise<IDocument> =>
  request<IDocument>(`documents/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(update) });

/**
 * Deletes a manual with its chunks and file
 *
 * @param {string} id
 *
 * @throws {RequestError} If the API refuses, e.g. while the manual is processing
 *
 * @returns {Promise<void>}
 */
export const deleteDocument = async (id: string): Promise<void> => request<void>(`documents/${id}`, { method: 'DELETE' });
