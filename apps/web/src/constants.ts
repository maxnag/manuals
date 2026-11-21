import { DocumentFormatEnum, REQUEST_ID_HEADER } from '@manuals/shared';

/**
 * Base URL of the NestJS API when API_URL is not set: the API's default local port
 */
export const API_URL_DEFAULT = 'http://localhost:3001';

/**
 * Path of the health check of the API, under API_PATH_PREFIX
 */
export const API_HEALTH_PATH = 'health';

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
 * API resources the browser may reach through the BFF; auth has its own routes that set the cookie, health its own route
 * that leaves out the checks
 */
export const BFF_RESOURCES: ReadonlySet<string> = new Set(['documents', 'chat', 'categories', 'settings']);

/**
 * Longest proxied path, in segments: an item of a nested collection (settings/providers/:provider)
 */
export const BFF_MAX_PATH_SEGMENTS = 3;

/**
 * Methods whose request body the BFF forwards: uploads and questions (POST), stored API keys (PUT),
 * new categories of a manual (PATCH)
 */
export const BFF_METHODS_WITH_BODY: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH']);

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
 * Page of the manuals list; a manual opens at DOCUMENTS_PATH/{id}
 */
export const DOCUMENTS_PATH = '/documents';

/**
 * Query key of the page a manual opens at: /documents/{id}?page=14
 */
export const DOCUMENT_PAGE_PARAM = 'page';

/**
 * Query key of the section a manual without pages opens at: /documents/{id}?section=Child%20lock
 */
export const DOCUMENT_SECTION_PARAM = 'section';

/**
 * File extensions and the format a manual is shown as, the same as the API parses them; the viewer is chosen by it
 */
export const DOCUMENT_FORMAT_BY_EXTENSION: Readonly<Record<string, DocumentFormatEnum>> = {
  '.pdf': DocumentFormatEnum.PDF,
  '.md': DocumentFormatEnum.MARKDOWN,
  '.markdown': DocumentFormatEnum.MARKDOWN
};

/**
 * Query key of where the reader came from; with DOCUMENT_FROM_CHAT the back button returns to the same place of the chat
 */
export const DOCUMENT_FROM_PARAM = 'from';

/**
 * Value of DOCUMENT_FROM_PARAM for a manual opened from a citation of the chat
 */
export const DOCUMENT_FROM_CHAT = 'chat';

/**
 * Query of the file route that asks for an attachment instead of an inline file
 */
export const DOCUMENT_DOWNLOAD_QUERY = 'download=1';

/**
 * Bytes of one range request of the PDF viewer, the default of pdf.js: the first one also tells the size of the file,
 * which the BFF cannot pass as Content-Length
 */
export const PDF_RANGE_CHUNK_BYTES = 65_536;

/**
 * Widest a page is shown at the "fit width" zoom, in CSS pixels: wider lines of a page are harder to read than to zoom
 */
export const PDF_PAGE_MAX_WIDTH_PX = 820;

/**
 * Factor of one zoom step; five steps from the fit width make a page three times larger
 */
export const PDF_ZOOM_STEP = 1.25;

/**
 * Smallest zoom, relative to the fit width
 */
export const PDF_ZOOM_MIN = 0.5;

/**
 * Largest zoom, relative to the fit width
 */
export const PDF_ZOOM_MAX = 4;

/**
 * Largest canvas of a page, in device pixels: the canvas area limit of iOS Safari; a page larger than that at the screen
 * density is rendered at a lower density instead of not at all
 */
export const PDF_MAX_CANVAS_PIXELS = 16_777_216;

/**
 * How far around the visible part pages are kept rendered, as an IntersectionObserver root margin: a screen above and
 * below, so scrolling does not show blank pages; pages farther away release their canvas
 */
export const PDF_RENDER_MARGIN = '100% 0px';

/**
 * Line of the screen, as a share of its height from the top, whose page is the current one: a page counts as read once
 * it fills the upper part of the screen, not when its last line leaves it
 */
export const PDF_CURRENT_PAGE_LINE = 0.3;

/**
 * Prefix of the sessionStorage key of the chat history, followed by the user id: a history is read only by the account
 * that wrote it, even if clearing it on sign-out failed
 */
export const CHAT_HISTORY_STORAGE_PREFIX = 'manuals:chat:';

/**
 * Version of the stored chat history, part of its key: a history written in another shape (e.g. before a source had a
 * list of categories) is never read back, and clearing by CHAT_HISTORY_STORAGE_PREFIX still removes it
 */
export const CHAT_HISTORY_FORMAT_VERSION = 2;

/**
 * Exchanges the chat history keeps, the newest: each carries the text of its fragments, and sessionStorage holds about 5 MB
 */
export const CHAT_HISTORY_MAX_EXCHANGES = 20;

/**
 * sessionStorage key of the scroll position the chat is left at for a manual; the chat returns there once and forgets it
 */
export const CHAT_SCROLL_STORAGE_KEY = 'manuals:chat-scroll';

/**
 * How often the manuals page re-reads the list while a document is queued or processing
 */
export const DOCUMENTS_POLL_INTERVAL_MS = 2000;

/**
 * SWR cache key of the manuals list; every reader of the list shares one cached copy and one poll
 */
export const DOCUMENTS_CACHE_KEY = 'documents';

/**
 * First element of the SWR cache key of a category list; the rest are the selected categories, so the list of every
 * category and each narrowed list are cached apart, and all of them are revalidated by this prefix
 */
export const CATEGORIES_CACHE_KEY = 'categories';

/**
 * Most category chips shown under a category field: enough to choose from at a glance, few enough for a phone screen;
 * typing narrows the rest
 */
export const CATEGORY_SUGGESTIONS_LIMIT = 8;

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
