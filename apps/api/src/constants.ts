import { readFileSync } from 'node:fs';
import path from 'node:path';

import { DOCUMENT_CATEGORY_SEPARATOR, DocumentFormatEnum } from '@manuals/shared';

/**
 * Version of the application: one version for the whole repository, raised by `pnpm release`; the deploy tag is "v" + it.
 * Read from apps/api/package.json, one level above this file (dist/constants.js, or src/constants.ts under Jest) —
 * moving this file to another folder changes the result
 */
export const APP_VERSION = (JSON.parse(readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as { readonly version: string })
  .version;

/**
 * Workspace used by the CLI tools (ingest, eval, MCP) that act without a user session;
 * seeded by db/migrations/002_default_workspace.sql
 */
export const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

/**
 * Scheme of the Authorization header: "Bearer <token>"
 */
export const AUTH_TOKEN_TYPE = 'Bearer';

/**
 * Seconds in a day: AUTH_SESSION_TTL_DAYS is configured in days, JWT expiry is set in seconds
 */
export const AUTH_SECONDS_PER_DAY = 86_400;

/**
 * Failed sign-ins of one email before it is locked: enough for typos, far too few to guess a password
 */
export const AUTH_LOGIN_MAX_FAILURES = 10;

/**
 * How long failed sign-ins of an email are counted, and how long it stays locked after the last of them
 */
export const AUTH_LOGIN_LOCK_SECONDS = 15 * 60;

/**
 * Redis key prefix of the failed sign-in counters; the key ends with the sha256 of the email, so Redis holds no addresses
 */
export const AUTH_LOGIN_FAILURES_KEY_PREFIX = 'auth:login-failures:';

/**
 * Random bytes of a password reset token: 256 bits, so guessing one is hopeless and a fast hash may store it
 */
export const AUTH_PASSWORD_RESET_TOKEN_BYTES = 32;

/**
 * Shortest time between two reset emails to one address: a form submitted twice sends one email, and the form cannot
 * be used to flood someone's mailbox
 */
export const AUTH_PASSWORD_RESET_COOLDOWN_SECONDS = 60;

/**
 * Redis key prefix of the reset email cooldown; the key ends with the sha256 of the email, so Redis holds no addresses
 */
export const AUTH_PASSWORD_RESET_COOLDOWN_KEY_PREFIX = 'auth:password-reset-cooldown:';

/**
 * Web page of a reset link; the token follows in the fragment, which browsers never send to a server, so it stays out
 * of access logs and Referer headers
 */
export const AUTH_PASSWORD_RESET_PAGE_PATH = '/reset-password#token=';

/**
 * How long one SMTP connection attempt or reply may take: a stuck mail server must not hold a background send forever
 */
export const MAIL_TIMEOUT_MS = 15_000;

/**
 * DI token of the active IFileStorage
 */
export const FILE_STORAGE = 'FILE_STORAGE';

/**
 * First bytes of every PDF file; the type of an upload is checked by them, not by its name or Content-Type
 */
export const DOCUMENT_PDF_SIGNATURE = '%PDF-';

/**
 * Highest copy number of an upload name: a document is its content, so another file under a taken name is stored
 * as "manual (1).pdf", "manual (2).pdf"… A bound keeps the search for a free name finite; nobody keeps a thousand
 * different files of one name
 */
export const DOCUMENT_FILE_NAME_MAX_NUMBER = 999;

/**
 * Attempts to store an upload under a free name: between finding the name free and inserting the row another upload
 * may take it, and the next attempt looks again
 */
export const DOCUMENT_FILE_NAME_ATTEMPTS = 3;

/**
 * Extension of a stored upload, with its dot as in INGEST_FORMAT_BY_EXTENSION: uploads are PDF only, checked by
 * DOCUMENT_PDF_SIGNATURE; another upload format passes its own extension to the storage key
 */
export const DOCUMENT_STORAGE_DEFAULT_EXTENSION = '.pdf';

/**
 * Media type of stored document file: uploads are PDF only, checked by DOCUMENT_PDF_SIGNATURE
 */
export const DOCUMENT_FILE_CONTENT_TYPE = 'application/pdf';

/**
 * Caching of a document file: only the browser of the user keeps it (private, never a shared proxy), and it asks the
 * API every time whether its copy is current (no-cache); the ETag answers with 304 and no body while the file is the same,
 * so a new version stored under the same document id is never shown stale
 */
export const DOCUMENT_FILE_CACHE_CONTROL = 'private, no-cache';

/**
 * Content-Security-Policy of a document file: a user's PDF opened straight from the API runs as a sandboxed document,
 * so nothing in it acts on the API origin. The web app shows PDFs with its own viewer, which reads the file and is not
 * affected; a browser may refuse its built-in PDF viewer in a sandbox, so opening the raw URL is not the way to read
 */
export const DOCUMENT_FILE_CONTENT_SECURITY_POLICY = 'sandbox';

/**
 * BullMQ queue of uploaded documents waiting for ingestion
 */
export const INGESTION_QUEUE = 'ingestion';

/**
 * Attempts of an ingestion job. Only infrastructure failures are retried: the database, the storage, an embedding
 * provider that stays down longer than the retries of its client. What the user has to fix — a broken PDF, a refused
 * API key — fails the same way every time and is not retried
 */
export const INGESTION_JOB_ATTEMPTS = 3;

/**
 * First retry delay of an ingestion job; doubles with each attempt
 */
export const INGESTION_JOB_BACKOFF_MS = 5_000;

/**
 * DI token of the IEmbeddingProvider of the server environment. Only WorkspaceProvidersService injects it:
 * every other service gets the providers of its workspace, which may be the user's own key
 */
export const SERVER_EMBEDDING_PROVIDER = 'SERVER_EMBEDDING_PROVIDER';

/**
 * pgvector HNSW indexes the `vector` type only up to this many dimensions
 */
export const PGVECTOR_HNSW_MAX_DIMS = 2000;

/**
 * pgvector from this version supports `hnsw.iterative_scan`: filtered HNSW search without lost results
 */
export const HEALTH_ITERATIVE_SCAN_SINCE: readonly [number, number] = [0, 8];

/**
 * Redis eviction policy BullMQ requires; any other policy may silently drop queued jobs
 */
export const HEALTH_REQUIRED_REDIS_EVICTION_POLICY = 'noeviction';

/**
 * Timeout of the Ollama model list request
 */
export const HEALTH_OLLAMA_TIMEOUT_MS = 3_000;

/**
 * OpenAI-compatible API of OpenAI; used for both chat and embeddings
 */
export const PROVIDER_OPENAI_BASE_URL = 'https://api.openai.com/v1';

/**
 * OpenAI-compatible API of Gemini; used for both chat and embeddings
 */
export const PROVIDER_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/';

/**
 * OpenAI-compatible API of DeepSeek
 */
export const PROVIDER_DEEPSEEK_BASE_URL = 'https://api.deepseek.com/v1';

/**
 * Local servers accept any key, the SDKs require a non-empty one
 */
export const PROVIDER_PLACEHOLDER_API_KEY = 'not-needed';

/**
 * HTTP statuses below 500 that mean "try again later" rather than "the request is wrong":
 * request timeout, conflict (lock contention), rate limit
 */
export const PROVIDER_TRANSIENT_HTTP_STATUSES: ReadonlySet<number> = new Set([408, 409, 429]);

/**
 * Every status from this one up is a server error: transient by definition
 */
export const PROVIDER_SERVER_ERROR_MIN_STATUS = 500;

/**
 * HTTP statuses that mean the API key itself is refused: unauthenticated, or no access to the model
 */
export const PROVIDER_KEY_REJECTED_STATUSES: ReadonlySet<number> = new Set([401, 403]);

/**
 * Error code OpenAI-compatible APIs send with 429 when the account has no money left — unlike a rate limit,
 * waiting does not help
 */
export const PROVIDER_QUOTA_ERROR_CODE = 'insufficient_quota';

/**
 * Cipher of the API keys users store: authenticated encryption, so a changed ciphertext or a copy bound to another row
 * fails to decrypt instead of yielding garbage
 */
export const PROVIDER_KEY_CIPHER = 'aes-256-gcm';

/**
 * Length of the master key of PROVIDER_KEY_CIPHER: AES-256
 */
export const PROVIDER_KEY_MASTER_KEY_BYTES = 32;

/**
 * Nonce length of AES-GCM recommended by NIST SP 800-38D; a new random one on every encryption
 */
export const PROVIDER_KEY_IV_BYTES = 12;

/**
 * Full-length authentication tag of AES-GCM
 */
export const PROVIDER_KEY_TAG_BYTES = 16;

/**
 * Characters of the start of an API key shown in its hint: the provider prefix ("sk-"), never enough to guess the key
 */
export const SETTINGS_KEY_HINT_PREFIX_LENGTH = 3;

/**
 * Characters of the end of an API key shown in its hint, as payment cards show the last digits
 */
export const SETTINGS_KEY_HINT_SUFFIX_LENGTH = 4;

/**
 * Text embedded to check an API key before it is stored: one token, so the check costs nothing
 */
export const PROVIDER_KEY_PROBE_TEXT = 'ping';

/**
 * Workspaces whose decrypted providers are kept in memory; the least recently stored one is dropped first.
 * Saves a decryption and new SDK clients on every request
 */
export const PROVIDER_WORKSPACE_CACHE_SIZE = 500;

/**
 * Retries of the SDK on 408 / 409 / 429 / 5xx and network errors, with exponential backoff
 */
export const EMBEDDING_MAX_RETRIES = 3;

/**
 * Timeout of one embeddings request; a cold local model can take a while to load
 */
export const EMBEDDING_REQUEST_TIMEOUT_MS = 120_000;

/**
 * DI token of the ordered fallback chain of IChatEndpoint of the server environment, before the model catalog is applied;
 * injected only by WorkspaceProvidersService
 */
export const SERVER_CHAT_ENDPOINTS = 'SERVER_CHAT_ENDPOINTS';

/**
 * Retries of the SDK inside one chat provider before falling back to the next one. Low on purpose: the next provider
 * is a faster way out of an outage than exponential backoff against the same one
 */
export const CHAT_MAX_RETRIES = 1;

/**
 * Nearest chunks fetched per query before fusion and deduplication. Translations of one section take several places,
 * so the depth must be well above TOP_K; also the hnsw.ef_search of the query, which must not be below its LIMIT
 */
export const SEARCH_CANDIDATES_PER_QUERY = 40;

/**
 * Reciprocal Rank Fusion constant: score = Σ 1 / (k + rank). 60 is the value of the original paper (Cormack et al., 2009);
 * a large k flattens the bonus of the first places, so one query cannot dominate the fused ranking
 */
export const SEARCH_RRF_K = 60;

/**
 * pgvector iterative index scan: keeps walking the HNSW graph until LIMIT rows pass the filters (workspace, category).
 * relaxed_order is faster than strict_order; the query re-sorts what it found
 */
export const SEARCH_ITERATIVE_SCAN = 'relaxed_order';

/**
 * Translation similarity of an embedding model without its own (models.duplicate_similarity is NULL): chunks in
 * different languages at least this similar are one passage, and only one of them stays in the top-k. Calibrated on
 * qwen3-embedding:8b, whose translations score ≥ 0.86 while different sections of one manual stay below it
 */
export const SEARCH_DUPLICATE_SIMILARITY_DEFAULT = 0.86;

/**
 * Detector scores of a short question this close to the best one count as a tie, broken in favour of a language the
 * workspace documents are written in. Measured on fixture questions: wrong guesses tie with the right language
 * (uk / bg 0.82 / 0.82, en / es 0.75 / 0.75). A full sentence is never tie-broken towards the documents: Russian and
 * Ukrainian stay this close on most fixture sentences (ru / uk 0.839 / 0.829), and their tie is broken by the alphabets
 */
export const LANGUAGE_QUERY_TIE_MARGIN = 0.02;

/**
 * Below this many letters the detector's language of a question is a guess, and the language named by the translation
 * model wins. Above it the detector wins, with East Slavic ties broken by the alphabets: the model once took a Belarusian
 * sentence for Ukrainian, and its own mistakes were all on one or two words ("E-5 piekarnik" → Latvian)
 */
export const LANGUAGE_QUERY_RELIABLE_MIN_LETTERS = 20;

/**
 * A language is a language of the workspace documents only with at least this share of the chunks of the most used
 * one. A stray chunk — a quotation that got a section of its own, a detector mistake — must not make its language
 * "present": a question in a present language is not translated, so the stray chunk would cost every such question
 * its second search signal. The mistake the other way is cheap: a real but small language is treated as absent and
 * its questions get one extra translation. Measured against the most used language, not all chunks, for the same
 * reason as the document share at ingestion: a manual in twenty languages gives each of them 5% of the chunks
 */
export const LANGUAGE_WORKSPACE_MIN_LEADER_SHARE = 0.1;

/**
 * A question in a language no document has is translated into this many document languages, most frequent first.
 * The multilingual embedding model already searches across languages; a translation is a second signal, and each one
 * costs an embedding and a search
 */
export const QUERY_TRANSLATION_MAX_LANGUAGES = 2;

/**
 * Output limit of the translation call: the question in a few languages as JSON
 */
export const QUERY_TRANSLATION_MAX_TOKENS = 512;

/**
 * Timeout of the translation call; translation is optional, so a slow provider must not hold the answer for long
 */
export const QUERY_TRANSLATION_TIMEOUT_MS = 30_000;

/**
 * Translations kept in memory; the same questions repeat (eval runs, popular questions)
 */
export const QUERY_TRANSLATION_CACHE_SIZE = 500;

/**
 * A category name: anything but DOCUMENT_CATEGORY_SEPARATOR, which splits a list of them typed in one line
 */
export const CATEGORY_NAME_PATTERN = new RegExp(`^[^${DOCUMENT_CATEGORY_SEPARATOR}]*$`, 'u');

/**
 * Characters of the beginning of a manual, after its title, given to the model that names the kind of product:
 * a cover and a table of contents tells it, and a longer text would only cost tokens
 */
export const APPLIANCE_TEXT_CHARS = 3000;

/**
 * Output limit of the call that names the kind of product: the answer is a few words, but a reasoning model spends
 * tokens before it, and with 20 tokens gpt-5-nano returned nothing at all
 */
export const APPLIANCE_MAX_TOKENS = 400;

/**
 * Timeout of the call that names the kind of product; the manual is indexed without it rather than held up
 */
export const APPLIANCE_TIMEOUT_MS = 30_000;

/**
 * Output limit of an answer: a few steps with citations for each of up to TOP_K fragments
 */
export const CHAT_ANSWER_MAX_TOKENS = 1024;

/**
 * Timeout of the answer call; a cold local model takes a while to load before the first token
 */
export const CHAT_ANSWER_TIMEOUT_MS = 120_000;

/**
 * Language of the "not found" answer when the language of the question is unknown or has no translation.
 * The phrase is never translated by a model: below the threshold the LLM is not called at all
 */
export const GUARDRAIL_FALLBACK_LANGUAGE = 'en';

/**
 * Directory of the static prompt files. Computed from the location of this file: src/constants.ts compiles to
 * dist/constants.js and nest-cli copies src/prompts to dist/prompts — moving this file to another folder breaks it
 */
export const PROMPTS_DIRECTORY = path.resolve(__dirname, 'prompts');

/**
 * File extensions and the format they are parsed as; the only list of supported files
 */
export const INGEST_FORMAT_BY_EXTENSION: Readonly<Record<string, DocumentFormatEnum>> = {
  '.pdf': DocumentFormatEnum.PDF,
  '.md': DocumentFormatEnum.MARKDOWN,
  '.markdown': DocumentFormatEnum.MARKDOWN
};

/**
 * Blocks with at least this many letters define the languages of a document. Detection on shorter blocks (headings,
 * table rows) is accepted only when it names one of those languages — "5. Чистка и уход" alone reads as Serbian
 */
export const INGEST_DOCUMENT_LANGUAGE_MIN_LETTERS = 40;

/**
 * A language is a language of the document only with at least this share of the letters of its most used language.
 * Captions under pictures, a foreign sentence or a brand slogan are not: in real manuals such noise stays below 3% of the
 * leading language, while every language of a multilingual manual is above 45%. Measured against the leading language,
 * not the whole text, so a manual in twenty languages (5% of the text each) keeps all of them
 */
export const INGEST_DOCUMENT_LANGUAGE_MIN_LEADER_SHARE = 0.1;

/**
 * Inside one section, a language with less than this share of the document letters of another language of the same
 * section is a quotation in it and does not vote for the language of the section. Without it a long quotation outvotes
 * a short section of a short document, and the section — its own text included — takes the language of the quotation.
 * The value sits in the gap measured on real manuals: any two languages a manual is really written in are within 45%
 * of each other, while a quotation that passes the document share above starts at 10%. A section written only
 * in the smaller language is not affected: it has no other language to be a quotation in
 */
export const INGEST_QUOTE_LANGUAGE_MAX_HOST_SHARE = 0.3;

/**
 * A PDF page with fewer letters is probably a scan or a full-page picture
 */
export const PDF_MIN_LETTERS_PER_TEXT_PAGE = 20;

/**
 * Placeholder titles that layout templates leave in PDF metadata; treated as "no title"
 */
export const PDF_PLACEHOLDER_TITLES: ReadonlySet<string> = new Set(['title', 'untitled', 'document', 'untitled document']);

/**
 * How many following lines may continue a heading wrapped across lines ("4.4 OptiHeat Control (3 step" + "Residual heat indicator)")
 */
export const STRUCTURE_MAX_HEADING_LINES = 3;

/**
 * Lines at the top and at the bottom of a page where running headers and footers live
 */
export const CLEANER_EDGE_LINES = 3;

/**
 * A line counts as a running header/footer when it repeats at the edge of at least this share of pages
 */
export const CLEANER_REPEATED_LINE_SHARE = 0.5;

/**
 * Running headers can only be told apart from content when there are enough pages to repeat on
 */
export const CLEANER_MIN_PAGES_FOR_REPEATS = 3;

/**
 * Separator of nested headings in a section path: "5. Cleaning › Pump filter"
 */
export const SECTION_SEPARATOR = ' › ';

/**
 * Longest line still considered a heading in plain text
 */
export const STRUCTURE_MAX_HEADING_LENGTH = 80;

/**
 * Most words a plain-text heading may have
 */
export const STRUCTURE_MAX_HEADING_WORDS = 10;

/**
 * Joins the sections of a chunk that absorbed small neighbouring sections
 */
export const CHUNK_SECTION_JOINER = ' | ';

/**
 * Sentence segmentation locale when the language of a block is unknown
 */
export const CHUNK_FALLBACK_LOCALE = 'en';

/**
 * Header rows of a Markdown table: the header and the "|---|" separator
 */
export const CHUNK_MARKDOWN_TABLE_HEADER_ROWS = 2;

/**
 * Separator of merged chunk contents
 */
export const CHUNK_MERGE_SEPARATOR = '\n\n';

/**
 * Room left for separators when a unit is split to fit next to the units already in a chunk
 */
export const CHUNK_SEPARATOR_SLACK_TOKENS = 4;

/**
 * Below this many letters language detection guesses; the caller inherits the language from neighbouring text
 */
export const LANGUAGE_DETECTION_MIN_LETTERS = 4;

/**
 * Repository root. Computed from the location of this file: src/constants.ts compiles to apps/api/dist/constants.js,
 * three levels below the root — moving this file to another folder changes the result
 */
export const CLI_REPOSITORY_ROOT = path.resolve(__dirname, '../../..');

/**
 * Directories ingested when neither --file nor --dir is given, relative to the repository root
 */
export const CLI_DEFAULT_DIRECTORIES = ['fixtures/manuals', 'storage'];

/**
 * Characters of a chunk shown by --show-chunks
 */
export const CLI_PREVIEW_LENGTH = 160;

/**
 * Eval set run when --set is not given, relative to the repository root: the committed questions over the fixtures
 */
export const EVAL_DEFAULT_SET = 'eval/fixtures.json';

/**
 * Directory of the saved eval runs, relative to the repository root; git-ignored
 */
export const EVAL_RESULTS_DIRECTORY = 'eval/results';

/**
 * Similarity thresholds tried by the calibration table: from clearly too permissive to clearly too strict
 * for the multilingual models in use (relevant fragments score ≈ 0.6–0.85, unrelated ones ≈ 0.2–0.45)
 */
export const EVAL_CALIBRATION_THRESHOLDS: readonly number[] = [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7];

/**
 * Name the MCP server reports to its clients
 */
export const MCP_SERVER_NAME = 'manuals';

/**
 * MCP tool that searches the manuals; the name comes from the assignment
 */
export const MCP_TOOL_SEARCH = 'search_appliance_docs';

/**
 * MCP tool that lists the categories of the manuals, so the model can pass an exact category to the search
 */
export const MCP_TOOL_CATEGORIES = 'list_categories';

/**
 * OpenTelemetry `service.name` of the API: the `service_name` label its lines get in Loki
 */
export const LOG_SERVICE_NAME = 'api';

/**
 * Paths whose requests are not logged: health checks run every few seconds and would bury the real traffic
 */
export const LOG_UNLOGGED_PATHS: ReadonlySet<string> = new Set(['/api/health']);
