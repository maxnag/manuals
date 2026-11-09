import path from 'node:path';

import { DocumentFormatEnum, EmbeddingProviderEnum } from '@manuals/shared';

/**
 * Workspace used by the CLI tools (ingest, eval, MCP) that act without a user session;
 * seeded by db/migrations/002_default_workspace.sql
 */
export const DEFAULT_WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

/**
 * DI token of the active IEmbeddingProvider
 */
export const EMBEDDING_PROVIDER = 'EMBEDDING_PROVIDER';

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
 * Retries of the SDK on 408 / 409 / 429 / 5xx and network errors, with exponential backoff
 */
export const EMBEDDING_MAX_RETRIES = 3;

/**
 * Timeout of one embeddings request; a cold local model can take a while to load
 */
export const EMBEDDING_REQUEST_TIMEOUT_MS = 120_000;

/**
 * Default base URLs of the OpenAI-compatible APIs of hosted providers
 */
export const EMBEDDING_HOSTED_BASE_URLS = {
  [EmbeddingProviderEnum.OPENAI]: 'https://api.openai.com/v1',
  [EmbeddingProviderEnum.GEMINI]: 'https://generativelanguage.googleapis.com/v1beta/openai/'
} as const;

/**
 * Local servers accept any key, the SDK requires a non-empty one
 */
export const EMBEDDING_PLACEHOLDER_API_KEY = 'not-needed';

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
