/**
 * Largest accepted upload: a long multilingual manual is 5–50 MB; the web form checks it before sending
 */
export const DOCUMENT_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

/**
 * Longest stored file name, and title, of an upload
 */
export const DOCUMENT_SOURCE_FILE_MAX_LENGTH = 200;

/**
 * Longest question POST /api/chat accepts; a question, not a document
 */
export const CHAT_QUESTION_MAX_LENGTH = 1000;

/**
 * Longest category name the API accepts, in a question or an upload
 */
export const CHAT_CATEGORY_MAX_LENGTH = 100;
