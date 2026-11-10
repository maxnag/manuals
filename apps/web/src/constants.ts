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
 * Page a visitor without a session is sent to
 */
export const AUTH_LOGIN_PATH = '/login';

/**
 * Registration page
 */
export const AUTH_REGISTER_PATH = '/register';

/**
 * Page a signed-in user lands on after signing in, and when opening a sign-in page while signed in
 */
export const AUTH_HOME_PATH = '/';

/**
 * Pages that work without a session; every other page sends a visitor without one to AUTH_LOGIN_PATH
 */
export const AUTH_PUBLIC_PATHS: ReadonlySet<string> = new Set([AUTH_LOGIN_PATH, AUTH_REGISTER_PATH]);

/**
 * Share of the token lifetime after which a page visit renews it: an active user is never signed out,
 * and a renewal happens at most once per half-life, not on every page
 */
export const AUTH_REFRESH_AFTER_SHARE = 0.5;

/**
 * API resources the browser may reach through the BFF; auth has its own routes that set the cookie, health stays server-side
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
 * SWR cache key of the manuals list; every reader of the list shares one cached copy and one poll
 */
export const DOCUMENTS_CACHE_KEY = 'documents';

/**
 * SWR cache key of the categories the chat can be restricted to
 */
export const CATEGORIES_CACHE_KEY = 'categories';

/**
 * Comma-separated ISO 639-1 codes, the format of the languages field of an upload; mirrors the API validation
 */
export const UPLOAD_LANGUAGES_PATTERN = '[a-z]{2}(,[a-z]{2})*';

/**
 * Bytes in a megabyte: file sizes and the upload limit are shown in MB
 */
export const UPLOAD_BYTES_IN_MB = 1024 * 1024;
