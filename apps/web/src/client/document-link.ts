import {
  DOCUMENTS_PATH,
  DOCUMENT_DOWNLOAD_QUERY,
  DOCUMENT_FROM_CHAT,
  DOCUMENT_FROM_PARAM,
  DOCUMENT_PAGE_PARAM,
  DOCUMENT_SECTION_PARAM
} from '../constants';
import type { IDocumentPlace } from '../interfaces/document-viewer.interface';

/**
 * Page of the viewer that shows a manual: at a page or a section when the place has one, marked as opened from the chat
 * when it was
 *
 * @param {string} documentId
 * @param {IDocumentPlace | null} place Place of the cited fragment; null for the start of the manual
 * @param {boolean} fromChat
 *
 * @returns {string}
 */
export const documentPlacePath = (documentId: string, place: IDocumentPlace | null, fromChat: boolean): string => {
  const query = new URLSearchParams();

  if (place && place.page !== null) {
    query.set(DOCUMENT_PAGE_PARAM, String(place.page));
  } else if (place?.section) {
    query.set(DOCUMENT_SECTION_PARAM, place.section);
  }

  if (fromChat) {
    query.set(DOCUMENT_FROM_PARAM, DOCUMENT_FROM_CHAT);
  }

  const path = `${DOCUMENTS_PATH}/${documentId}`;
  const search = query.toString();

  return search ? `${path}?${search}` : path;
};

/**
 * BFF route of the original file of a manual, without the /api prefix, as request() and fetchAPI() take it
 *
 * @param {string} documentId
 *
 * @returns {string}
 */
export const documentFileRoute = (documentId: string): string => `documents/${documentId}/file`;

/**
 * Link that saves the original file of a manual instead of showing it
 *
 * @param {string} documentId
 *
 * @returns {string}
 */
export const documentDownloadPath = (documentId: string): string => `/api/${documentFileRoute(documentId)}?${DOCUMENT_DOWNLOAD_QUERY}`;

/**
 * Place to open a manual at, read from the query: a page is a whole number from 1, a section a non-empty heading;
 * anything else opens the start. The last page is not known until the file is read, the viewer clamps it
 *
 * @param {URLSearchParams} query
 *
 * @returns {IDocumentPlace}
 */
export const requestedPlace = (query: Pick<URLSearchParams, 'get'>): IDocumentPlace => {
  const pageValue = query.get(DOCUMENT_PAGE_PARAM);
  const page = pageValue === null ? Number.NaN : +pageValue;
  const section = query.get(DOCUMENT_SECTION_PARAM)?.trim();

  return { page: Number.isInteger(page) && page >= 1 ? page : null, section: section || null };
};
