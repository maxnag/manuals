/**
 * Base URL of the NestJS API when API_URL is not set: the API's default local port
 */
export const API_URL_DEFAULT = 'http://localhost:3001';

/**
 * Global prefix of every API route
 */
export const API_PATH_PREFIX = '/api';

/**
 * Name of the httpOnly cookie that holds the session token; browser JavaScript can never read it
 */
export const SESSION_COOKIE_NAME = 'manuals_session';

/**
 * API resources the browser may reach through the BFF; sessions and health stay server-side
 */
export const BFF_RESOURCES: ReadonlySet<string> = new Set(['documents', 'chat', 'categories']);

/**
 * Longest proxied path, in segments: a collection or one item of it (documents/:id)
 */
export const BFF_MAX_PATH_SEGMENTS = 2;

/**
 * Request headers forwarded to the API; the multipart boundary of an upload lives in content-type
 */
export const BFF_FORWARDED_REQUEST_HEADERS: readonly string[] = ['content-type', 'accept'];

/**
 * Response headers passed back to the browser
 */
export const BFF_FORWARDED_RESPONSE_HEADERS: readonly string[] = ['content-type'];

/**
 * How often the manuals page re-reads the list while a document is queued or processing
 */
export const DOCUMENTS_POLL_INTERVAL_MS = 2000;

/**
 * Comma-separated ISO 639-1 codes, the format of the languages field of an upload; mirrors the API validation
 */
export const UPLOAD_LANGUAGES_PATTERN = '[a-z]{2}(,[a-z]{2})*';
