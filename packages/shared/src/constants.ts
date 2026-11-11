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

/**
 * Longest email accepted: the limit of RFC 5321 for a forward path
 */
export const AUTH_EMAIL_MAX_LENGTH = 254;

/**
 * Shortest password accepted: the NIST SP 800-63B minimum for a password chosen by the user
 */
export const AUTH_PASSWORD_MIN_LENGTH = 8;

/**
 * Longest password accepted: long enough for passphrases and password managers, short enough that hashing it is cheap
 */
export const AUTH_PASSWORD_MAX_LENGTH = 128;

/**
 * Longest first or last name accepted
 */
export const AUTH_NAME_MAX_LENGTH = 100;

/**
 * Shortest API key accepted: shorter strings are typos, not keys of any provider
 */
export const PROVIDER_API_KEY_MIN_LENGTH = 20;

/**
 * Longest API key accepted: well above the longest keys providers issue, short enough to refuse pasted documents
 */
export const PROVIDER_API_KEY_MAX_LENGTH = 512;
