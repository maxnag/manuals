import { REQUEST_ID_HEADER } from '@manuals/shared';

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
 * Page that emails a password reset link
 */
export const AUTH_FORGOT_PASSWORD_PATH = '/forgot-password';

/**
 * Page of the emailed reset link; the API puts the token into the fragment, as RESET_TOKEN_FRAGMENT_KEY
 */
export const AUTH_RESET_PASSWORD_PATH = '/reset-password';

/**
 * Key of the token in the fragment of a reset link: /reset-password#token=…
 */
export const RESET_TOKEN_FRAGMENT_KEY = 'token';

/**
 * Page a signed-in user lands on after signing in, and when opening a sign-in page while signed in
 */
export const AUTH_HOME_PATH = '/';

/**
 * Pages that work without a session; every other page sends a visitor without one to AUTH_LOGIN_PATH, and these send
 * a signed-in user home
 */
export const AUTH_PUBLIC_PATHS: ReadonlySet<string> = new Set([AUTH_LOGIN_PATH, AUTH_REGISTER_PATH, AUTH_FORGOT_PASSWORD_PATH]);

/**
 * Pages that open with a session and without one: a reset link may be opened in a browser that is still signed in,
 * and a redirect home would lose it
 */
export const AUTH_OPEN_PATHS: ReadonlySet<string> = new Set([AUTH_RESET_PASSWORD_PATH]);

/**
 * Share of the token lifetime after which a page visit renews it: an active user is never signed out,
 * and a renewal happens at most once per half-life, not on every page
 */
export const AUTH_REFRESH_AFTER_SHARE = 0.5;

/**
 * API resources the browser may reach through the BFF; auth has its own routes that set the cookie, health stays server-side
 */
export const BFF_RESOURCES: ReadonlySet<string> = new Set(['documents', 'chat', 'categories', 'settings']);

/**
 * Longest proxied path, in segments: an item of a nested collection (settings/providers/:provider)
 */
export const BFF_MAX_PATH_SEGMENTS = 3;

/**
 * Methods whose request body the BFF forwards: uploads and questions (POST), stored API keys (PUT)
 */
export const BFF_METHODS_WITH_BODY: ReadonlySet<string> = new Set(['POST', 'PUT']);

/**
 * Request headers forwarded to the API: the multipart boundary of an upload lives in content-type; range, if-range and
 * if-none-match let the PDF viewer load a document file by parts and revalidate its copy instead of downloading it again
 */
export const BFF_FORWARDED_REQUEST_HEADERS: readonly string[] = ['content-type', 'accept', 'range', 'if-range', 'if-none-match'];

/**
 * Response headers passed back to the browser: the request id lets a user report a failure by it; the rest describe a
 * document file — which bytes of how many (content-range, accept-ranges), its version and caching (etag, cache-control),
 * how it is saved (content-disposition) and how the browser treats it (nosniff, sandbox CSP). Content-Length is not
 * listed: Next drops it from every route handler response and sends the body chunked, so the size of a file reaches
 * the browser only as the total of content-range
 */
export const BFF_FORWARDED_RESPONSE_HEADERS: readonly string[] = [
  'content-type',
  REQUEST_ID_HEADER,
  'content-range',
  'accept-ranges',
  'etag',
  'cache-control',
  'content-disposition',
  'x-content-type-options',
  'content-security-policy'
];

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
 * SWR cache key of the provider settings; the settings page and the "add your key" banners share it
 */
export const SETTINGS_CACHE_KEY = 'settings';

/**
 * Page where the user stores an API key
 */
export const SETTINGS_PATH = '/settings';

/**
 * Where a provider issues API keys, linked from the key field
 */
export const SETTINGS_KEY_PAGES: Readonly<Record<string, string>> = { openai: 'https://platform.openai.com/api-keys' };

/**
 * Input tokens of a typical question: the system prompt, up to five manual fragments and the question, plus its
 * translation. A rough estimate for comparing models, not a bill
 */
export const COST_QUESTION_INPUT_TOKENS = 3000;

/**
 * Output tokens of a typical question: the answer with citations and the reasoning of a reasoning model
 */
export const COST_QUESTION_OUTPUT_TOKENS = 800;

/**
 * Questions a price is quoted for: a price per question is a fraction of a cent, which says nothing to anyone
 */
export const COST_QUESTIONS_PER_QUOTE = 1000;

/**
 * Tokens of a typical manual page
 */
export const COST_PAGE_TOKENS = 500;

/**
 * Pages an indexing price is quoted for
 */
export const COST_PAGES_PER_QUOTE = 100;

/**
 * Prices are per million tokens, as providers bill them
 */
export const COST_TOKENS_PER_PRICE_UNIT = 1_000_000;

/**
 * Smallest amount shown as is; less is shown as "less than a cent"
 */
export const COST_MIN_SHOWN_USD = 0.01;

/**
 * Comma-separated ISO 639-1 codes, the format of the languages field of an upload; mirrors the API validation
 */
export const UPLOAD_LANGUAGES_PATTERN = '[a-z]{2}(,[a-z]{2})*';

/**
 * Bytes in a megabyte: file sizes and the upload limit are shown in MB
 */
export const UPLOAD_BYTES_IN_MB = 1024 * 1024;

/**
 * OpenTelemetry `service.name` of the web app: the `service_name` label its lines get in Loki
 */
export const LOG_SERVICE_NAME = 'web';

/**
 * ISO 639-1 codes of languages written right to left. A fixed list, not Intl.Locale#getTextInfo(): Firefox does not
 * implement it, and the direction of an answer must not depend on the browser
 */
export const RTL_LANGUAGES: ReadonlySet<string> = new Set(['ar', 'dv', 'fa', 'he', 'ps', 'sd', 'ug', 'ur', 'yi']);
