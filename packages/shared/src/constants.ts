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
 * Most categories of one manual, and so of one filter: a manual must have every category of a filter, so a longer
 * filter matches nothing. A few tags (a room, a kind of device, a brand) describe a manual; more is a list, not a filter
 */
export const DOCUMENT_CATEGORIES_MAX = 5;

/**
 * Separator of categories typed in one line ("oven, kitchen"); a category name never contains it,
 * so a list in a form or on the command line always splits the same way
 */
export const DOCUMENT_CATEGORY_SEPARATOR = ',';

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
 * How long a password reset link works: long enough to find the email, short enough that a link left in a mailbox
 * soon stops working
 */
export const AUTH_PASSWORD_RESET_TTL_MINUTES = 60;

/**
 * Shortest API key accepted: shorter strings are typos, not keys of any provider
 */
export const PROVIDER_API_KEY_MIN_LENGTH = 20;

/**
 * Longest API key accepted: well above the longest keys providers issue, short enough to refuse pasted documents
 */
export const PROVIDER_API_KEY_MAX_LENGTH = 512;

/**
 * Header that carries the id of one user request from the web app to the API and back to the browser, so the log
 * lines of both services can be found by one value
 */
export const REQUEST_ID_HEADER = 'x-request-id';

/**
 * Field of a log line that holds its text: the services log objects with a `message` field, so plain strings go there too
 */
export const LOG_MESSAGE_KEY = 'message';

/**
 * Field of a log line that holds the request id; a field, not a Loki label: one value per request would create a
 * stream per request
 */
export const LOG_REQUEST_ID_KEY = 'request_id';

/**
 * OpenTelemetry `service.namespace` of every service of the project; tells its logs apart from other projects in a
 * shared Grafana
 */
export const LOG_SERVICE_NAMESPACE = 'manuals';

/**
 * Fields replaced with "[Redacted]" in every log line, at the top level and one level down: a guard against a
 * credential that reaches a log by mistake, on top of the rule never to log one
 */
export const LOG_REDACT_PATHS: readonly string[] = ['authorization', 'cookie', 'password', 'token', 'api_key'].flatMap(key => [
  key,
  `*.${key}`
]);

/**
 * Default of OTEL_NODE_RESOURCE_DETECTORS: what the log exporter attaches to every line. "env" is
 * OTEL_RESOURCE_ATTRIBUTES, "serviceinstance" an id per process; the SDK default ("all") also sends the host id, the OS
 * user and the full command line to the log store
 */
export const LOG_OTEL_RESOURCE_DETECTORS = 'env,serviceinstance';
