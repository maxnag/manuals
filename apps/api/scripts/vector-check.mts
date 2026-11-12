/**
 * Diagnostics of the vector search, executed by Node's built-in TypeScript type stripping without a build step:
 * `node --env-file-if-exists=../../.env scripts/vector-check.mts --question "..." [--workspace <uuid>]
 * [--category <name>] [--top 10]`.
 *
 * Embeds the question with the server embedding model of `.env` and checks, step by step:
 * 1. dimensions: `.env`, the model catalog, the stored vectors and the HNSW index agree, and stay within pgvector limits;
 * 2. the dot product and the cosine computed by hand equal the ones pgvector computes;
 * 3. the lengths (norms) of the vectors: are they normalized, so that the cosine equals the dot product;
 * 4. the nearest chunks with and without the query instruction;
 * 5. the query plan uses the HNSW index of the model;
 * 6. recall: how many of the exact nearest neighbours (full scan) the HNSW index finds.
 *
 * The vector query repeats SearchRepository.findNearest: change both together.
 * Read-only: it changes nothing in the database.
 */
import { parseArgs } from 'node:util';
import { Client } from 'pg';

/**
 * pgvector HNSW indexes the vector type only up to this many dimensions (PGVECTOR_HNSW_MAX_DIMS in src/constants.ts)
 */
const HNSW_MAX_DIMS = 2000;

/**
 * Candidates per query of the search (SEARCH_CANDIDATES_PER_QUERY in src/constants.ts)
 */
const CANDIDATES = 40;

/**
 * Iterative index scan of the search (SEARCH_ITERATIVE_SCAN in src/constants.ts)
 */
const ITERATIVE_SCAN = 'relaxed_order';

/**
 * First pgvector version with iterative index scans
 */
const ITERATIVE_SCAN_MIN_VERSION = [0, 8, 0];

/**
 * How far from 1 the length of a vector may be to call it normalized
 */
const NORM_TOLERANCE = 1e-3;

/**
 * Coordinates shown in the dot product walkthrough
 */
const SHOWN_COORDINATES = 5;

/**
 * Status of a document that is searched (DocumentStatusEnum.READY)
 */
const STATUS_READY = 'ready';

/**
 * Base URLs of the embedding providers without a configurable URL (src/constants.ts)
 */
const PROVIDER_BASE_URLS: Readonly<Record<string, string | undefined>> = {
  ollama: process.env.OLLAMA_BASE_URL,
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai/',
  custom: process.env.CUSTOM_BASE_URL
};

/**
 * API keys of the embedding providers; local servers need none
 */
const PROVIDER_API_KEYS: Readonly<Record<string, string | undefined>> = {
  ollama: 'not-needed',
  openai: process.env.OPENAI_API_KEY,
  gemini: process.env.GEMINI_API_KEY,
  custom: process.env.CUSTOM_API_KEY ?? 'not-needed'
};

/**
 * Embedding model of the server configuration
 */
interface IEmbeddingConfig {
  /**
   * Provider code: ollama, openai, gemini, custom
   */
  readonly provider: string;
  /**
   * Model name
   */
  readonly model: string;
  /**
   * Requested dimensions
   */
  readonly dims: number;
  /**
   * Instruction prepended to queries of an asymmetric model, empty for a symmetric one
   */
  readonly instruction: string;
  /**
   * OpenAI-compatible base URL
   */
  readonly baseURL: string;
  /**
   * API key
   */
  readonly apiKey: string;
}

/**
 * Options of the command line
 */
interface IOptions {
  /**
   * Question to search with
   */
  readonly question: string;
  /**
   * Workspace to search; the one with the most vectors of the model when absent
   */
  readonly workspace?: string;
  /**
   * Category filter
   */
  readonly category?: string;
  /**
   * Rows shown in the nearest chunks
   */
  readonly top: number;
}

/**
 * Nearest chunk returned by the vector query
 */
interface INearestRow {
  /**
   * Chunk id
   */
  readonly id: string;
  /**
   * Source file
   */
  readonly sourceFile: string;
  /**
   * First page
   */
  readonly pageFrom: number | null;
  /**
   * Language of the chunk
   */
  readonly language: string | null;
  /**
   * Text of the chunk
   */
  readonly content: string;
  /**
   * Vector of the chunk as pgvector text, '[0.1,0.2,...]'
   */
  readonly embedding: string;
  /**
   * Cosine similarity, 1 − cosine distance
   */
  readonly score: number;
}

/**
 * Embedding model of the catalog with what is stored for it
 */
interface IModelRow {
  /**
   * Model id
   */
  readonly id: number;
  /**
   * Provider code
   */
  readonly provider: string;
  /**
   * Model name
   */
  readonly model: string;
  /**
   * Dimensions in the catalog
   */
  readonly dims: number;
  /**
   * Similarity threshold, null before calibration
   */
  readonly threshold: number | null;
  /**
   * Stored vectors
   */
  readonly vectors: number;
  /**
   * Distinct dimensions of the stored vectors
   */
  readonly storedDims: number[];
  /**
   * Whether the HNSW index of the model exists
   */
  readonly hasIndex: boolean;
}

/**
 * Result of the dimension checks
 */
interface IDimensionCheck {
  /**
   * Catalog row of the configured model
   */
  readonly model?: IModelRow;
  /**
   * Whether pgvector supports hnsw.iterative_scan
   */
  readonly iterativeScan: boolean;
}

/**
 * Problems found; a non-empty list makes the exit code 1
 */
const problems: string[] = [];

/**
 * Prints a section header
 *
 * @param {string} title
 *
 * @returns {void}
 */
const section = (title: string): void => {
  console.log(`\n${'─'.repeat(100)}\n${title}\n${'─'.repeat(100)}`);
};

/**
 * Prints a passed or failed check; a failed one is remembered as a problem
 *
 * @param {boolean} ok
 * @param {string} message
 *
 * @returns {void}
 */
const check = (ok: boolean, message: string): void => {
  console.log(`${ok ? '  ✔' : '  ✘'} ${message}`);

  if (!ok) {
    problems.push(message);
  }
};

/**
 * Prints a remark that is not a failure
 *
 * @param {string} message
 *
 * @returns {void}
 */
const note = (message: string): void => {
  console.log(`  · ${message}`);
};

/**
 * Formats a number with a fixed count of decimals, keeping the sign column
 *
 * @param {number} value
 * @param {number} decimals
 *
 * @returns {string}
 */
const fixed = (value: number, decimals = 4): string => (value < 0 ? '' : ' ') + value.toFixed(decimals);

/**
 * One line of a chunk text, cut to a width
 *
 * @param {string} text
 * @param {number} width
 *
 * @returns {string}
 */
const snippet = (text: string, width: number): string => {
  const line = text.replaceAll(/\s+/g, ' ').trim();

  return line.length > width ? `${line.slice(0, width - 1)}…` : line;
};

/**
 * Dot product: multiply the coordinates pairwise and add the products up
 *
 * @param {readonly number[]} a
 * @param {readonly number[]} b
 *
 * @returns {number}
 */
const dot = (a: readonly number[], b: readonly number[]): number => {
  let sum = 0;

  for (let index = 0; index < a.length; index++) {
    sum += (a[index] ?? 0) * (b[index] ?? 0);
  }

  return sum;
};

/**
 * Length of a vector: the square root of its dot product with itself (Pythagoras in many dimensions)
 *
 * @param {readonly number[]} a
 *
 * @returns {number}
 */
const norm = (a: readonly number[]): number => Math.sqrt(dot(a, a));

/**
 * Parses a vector in the pgvector text format
 *
 * @param {string} text '[0.1,0.2,...]'
 *
 * @returns {number[]}
 */
const parseVector = (text: string): number[] => text.slice(1, -1).split(',').map(Number);

/**
 * Writes a vector in the pgvector text format
 *
 * @param {readonly number[]} vector
 *
 * @returns {string}
 */
const toVector = (vector: readonly number[]): string => `[${vector.join(',')}]`;

/**
 * Reads the command line
 *
 * @throws {Error} If the question is missing or --top is not a positive integer
 *
 * @returns {IOptions}
 */
const readOptions = (): IOptions => {
  const { values } = parseArgs({
    allowPositionals: true,
    options: {
      question: { type: 'string', short: 'q' },
      workspace: { type: 'string', short: 'w' },
      category: { type: 'string', short: 'c' },
      top: { type: 'string', short: 't', default: '10' }
    }
  });
  const top = +(values.top ?? '');

  if (!values.question?.trim()) {
    throw new Error('Usage: vector-check.mts --question "..." [--workspace <uuid>] [--category <name>] [--top 10]');
  }

  if (!Number.isInteger(top) || top < 1 || top > CANDIDATES) {
    throw new Error(`--top must be an integer from 1 to ${CANDIDATES}`);
  }

  return { question: values.question.trim(), workspace: values.workspace, category: values.category, top };
};

/**
 * Reads the server embedding model from the environment
 *
 * @throws {Error} If a variable is missing
 *
 * @returns {IEmbeddingConfig}
 */
const readEmbeddingConfig = (): IEmbeddingConfig => {
  const provider = process.env.EMBEDDING_PROVIDER ?? '';
  const model = process.env.EMBEDDING_MODEL ?? '';
  const dims = +(process.env.EMBEDDING_DIMS ?? '');
  const baseURL = PROVIDER_BASE_URLS[provider];
  const apiKey = PROVIDER_API_KEYS[provider];

  if (!model || !Number.isInteger(dims) || dims < 1) {
    throw new Error('EMBEDDING_MODEL and EMBEDDING_DIMS must be set in .env');
  }

  if (!baseURL || !apiKey) {
    throw new Error(`Embedding provider "${provider}" has no base URL or API key in .env`);
  }

  return { provider, model, dims, instruction: process.env.EMBEDDING_QUERY_INSTRUCTION ?? '', baseURL, apiKey };
};

/**
 * Embeds texts with an OpenAI-compatible /embeddings endpoint, the way the API does
 *
 * @param {IEmbeddingConfig} config
 * @param {readonly string[]} texts
 *
 * @throws {Error} If the request fails or returns vectors of other dimensions
 *
 * @returns {Promise<number[][]>}
 */
const embed = async (config: IEmbeddingConfig, texts: readonly string[]): Promise<number[][]> => {
  const base = config.baseURL.endsWith('/') ? config.baseURL : `${config.baseURL}/`;
  const response = await fetch(`${base}embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({ model: config.model, input: texts, dimensions: config.dims, encoding_format: 'float' })
  });

  if (!response.ok) {
    throw new Error(`Embedding request failed: ${response.status} ${await response.text()}`);
  }

  const { data } = (await response.json()) as { data: { index: number; embedding: number[] }[] };
  const vectors = data.toSorted((a, b) => a.index - b.index).map(item => item.embedding);
  const wrong = vectors.find(vector => vector.length !== config.dims);

  if (wrong !== undefined) {
    throw new Error(`${config.model} returned ${wrong.length} dimensions instead of ${config.dims}: does the server support "dimensions"?`);
  }

  return vectors;
};

/**
 * Text the API embeds for a query: asymmetric models get the instruction
 *
 * @param {IEmbeddingConfig} config
 * @param {string} question
 *
 * @returns {string}
 */
const queryInput = (config: IEmbeddingConfig, question: string): string =>
  config.instruction ? `Instruct: ${config.instruction}\nQuery: ${question}` : question;

/**
 * Compares two versions written as 'x.y.z'
 *
 * @param {string} version
 * @param {readonly number[]} minimum
 *
 * @returns {boolean} Whether the version is at least the minimum
 */
const versionAtLeast = (version: string, minimum: readonly number[]): boolean => {
  const parts = version.split('.').map(Number);

  for (let index = 0; index < minimum.length; index++) {
    const part = parts[index] ?? 0;
    const wanted = minimum[index] ?? 0;

    if (part !== wanted) {
      return part > wanted;
    }
  }

  return true;
};

/**
 * Nearest chunks of a vector, as SearchRepository.findNearest finds them. With `exact` the index is switched off,
 * so Postgres compares the vector with every chunk: slow, but the true answer
 *
 * @param {Client} client
 * @param {object} query
 * @param {number} query.modelId
 * @param {number} query.dims
 * @param {readonly number[]} query.vector
 * @param {string} query.workspaceId
 * @param {string} [query.category]
 * @param {boolean} query.iterativeScan Whether pgvector supports hnsw.iterative_scan (0.8+); older versions reject it
 * @param {boolean} [query.exact]
 * @param {boolean} [query.explain] Returns the plan instead of the rows
 *
 * @returns {Promise<{ rows: INearestRow[]; plan: string[] }>}
 */
const findNearest = async (
  client: Client,
  query: {
    readonly modelId: number;
    readonly dims: number;
    readonly vector: readonly number[];
    readonly workspaceId: string;
    readonly category?: string;
    readonly iterativeScan: boolean;
    readonly exact?: boolean;
    readonly explain?: boolean;
  }
): Promise<{ rows: INearestRow[]; plan: string[] }> => {
  const { modelId, dims } = query;
  const sql = `WITH nearest AS MATERIALIZED (
       SELECT c.id::text AS "id", d.source_file AS "sourceFile", c.page_from AS "pageFrom", c.language, c.content,
              e.embedding::vector(${dims})::text AS embedding,
              e.embedding::vector(${dims}) <=> $1::vector(${dims}) AS distance
       FROM chunk_embeddings e
       JOIN chunks c ON c.id = e.chunk_id
       JOIN documents d ON d.id = c.document_id
       WHERE e.model_id = ${modelId}
         AND d.workspace_id = $2
         AND d.status = $3
         AND ($4::text IS NULL OR d.category = $4)
       ORDER BY e.embedding::vector(${dims}) <=> $1::vector(${dims})
       LIMIT $5
     )
     SELECT *, 1 - distance AS score FROM nearest ORDER BY distance`;
  const params = [toVector(query.vector), query.workspaceId, STATUS_READY, query.category ?? null, CANDIDATES];

  await client.query('BEGIN');

  try {
    await client.query(`SELECT set_config('hnsw.ef_search', $1, true)`, [String(CANDIDATES)]);

    if (query.iterativeScan) {
      await client.query(`SELECT set_config('hnsw.iterative_scan', $1, true)`, [ITERATIVE_SCAN]);
    }

    if (query.exact) {
      await client.query('SET LOCAL enable_indexscan = off');
      await client.query('SET LOCAL enable_bitmapscan = off');
    }

    if (query.explain) {
      const { rows } = await client.query<{ 'QUERY PLAN': string }>(`EXPLAIN (ANALYZE, COSTS OFF) ${sql}`, params);

      return { rows: [], plan: rows.map(row => row['QUERY PLAN']) };
    }

    const { rows } = await client.query<INearestRow>(sql, params);

    return { rows: rows.map(row => ({ ...row, score: +row.score })), plan: [] };
  } finally {
    await client.query('ROLLBACK');
  }
};

/**
 * Step 1: dimensions of the configuration, the catalog, the stored vectors and the indexes
 *
 * @param {Client} client
 * @param {IEmbeddingConfig} config
 *
 * @returns {Promise<IDimensionCheck>}
 */
const checkDimensions = async (client: Client, config: IEmbeddingConfig): Promise<IDimensionCheck> => {
  section('1. Dimensions: .env ↔ model catalog ↔ stored vectors ↔ HNSW index');

  const { rows: extension } = await client.query<{ extversion: string }>(`SELECT extversion FROM pg_extension WHERE extname = 'vector'`);
  const version = extension[0]?.extversion ?? 'not installed';

  const iterativeScan = versionAtLeast(version, ITERATIVE_SCAN_MIN_VERSION);

  check(extension.length > 0, `pgvector ${version}`);
  check(
    iterativeScan,
    `pgvector ≥ ${ITERATIVE_SCAN_MIN_VERSION.join('.')}: the API sets hnsw.iterative_scan, older versions reject it` +
      (iterativeScan ? '' : ' (this script goes on without it; docker-compose.yml runs 0.8.7)')
  );

  check(
    config.dims <= HNSW_MAX_DIMS,
    `EMBEDDING_DIMS=${config.dims} ≤ ${HNSW_MAX_DIMS} (HNSW limit of the vector type; the API refuses to start otherwise)`
  );

  const { rows: models } = await client.query<IModelRow>(
    `SELECT m.id, p.code AS provider, m.model, m.dims, m.score_threshold AS threshold,
            count(e.chunk_id)::int AS vectors,
            coalesce(array_agg(DISTINCT vector_dims(e.embedding)) FILTER (WHERE e.chunk_id IS NOT NULL), '{}') AS "storedDims",
            EXISTS (SELECT 1 FROM pg_indexes i WHERE i.indexname = 'chunk_embeddings_model_' || m.id || '_hnsw_idx') AS "hasIndex"
     FROM models m
     JOIN providers p ON p.id = m.provider_id
     LEFT JOIN chunk_embeddings e ON e.model_id = m.id
     WHERE m.kind = 'embedding'
     GROUP BY m.id, p.code
     ORDER BY m.id`
  );

  console.log(
    `\n  ${'id'.padEnd(4)}${'provider/model'.padEnd(40)}${'dims'.padEnd(7)}${'vectors'.padEnd(10)}${'stored dims'.padEnd(14)}${'index'.padEnd(8)}threshold`
  );

  for (const model of models) {
    const active = model.provider === config.provider && model.model === config.model && model.dims === config.dims;

    console.log(
      `${active ? '→ ' : '  '}${String(model.id).padEnd(4)}${(model.provider + '/' + model.model).padEnd(40)}${String(model.dims).padEnd(7)}` +
        `${String(model.vectors).padEnd(10)}${(model.storedDims.join(',') || '—').padEnd(14)}${(model.hasIndex ? 'yes' : 'no').padEnd(8)}` +
        `${model.threshold ?? '—'}`
    );
  }

  console.log('  (→ the model of .env)\n');

  for (const model of models.filter(row => row.vectors > 0)) {
    check(
      model.storedDims.length === 1 && model.storedDims[0] === model.dims,
      `model ${model.id}: every stored vector has ${model.dims} dimensions`
    );
    check(model.hasIndex, `model ${model.id}: HNSW index chunk_embeddings_model_${model.id}_hnsw_idx exists`);
  }

  const active = models.find(row => row.provider === config.provider && row.model === config.model && row.dims === config.dims);

  check(active !== undefined, `${config.provider}/${config.model}@${config.dims} is in the catalog`);

  if (active !== undefined) {
    check(active.vectors > 0, `${config.provider}/${config.model}@${config.dims} has vectors (${active.vectors}): otherwise run ingestion`);
    note(
      active.threshold === null
        ? 'no similarity threshold yet: run pnpm eval -- --retrieval-only'
        : `similarity threshold of the model: ${active.threshold}`
    );
  }

  return { model: active, iterativeScan };
};

/**
 * Picks the workspace to search: the given one, or the one with the most vectors of the model
 *
 * @param {Client} client
 * @param {number} modelId
 * @param {string} [workspace]
 *
 * @returns {Promise<string | undefined>}
 */
const pickWorkspace = async (client: Client, modelId: number, workspace?: string): Promise<string | undefined> => {
  if (workspace !== undefined) {
    return workspace;
  }

  const { rows } = await client.query<{ workspaceId: string; vectors: number }>(
    `SELECT d.workspace_id AS "workspaceId", count(*)::int AS vectors
     FROM chunk_embeddings e
     JOIN chunks c ON c.id = e.chunk_id
     JOIN documents d ON d.id = c.document_id
     WHERE e.model_id = $1 AND d.status = $2
     GROUP BY d.workspace_id
     ORDER BY vectors DESC
     LIMIT 1`,
    [modelId, STATUS_READY]
  );

  return rows[0]?.workspaceId;
};

/**
 * Step 2: the dot product and the cosine of the question and the best chunk, by hand and by pgvector
 *
 * @param {Client} client
 * @param {readonly number[]} question
 * @param {INearestRow} best
 *
 * @returns {Promise<void>}
 */
const checkCosine = async (client: Client, question: readonly number[], best: INearestRow): Promise<void> => {
  section('2. Dot product and cosine: by hand vs pgvector (question ↔ best chunk)');

  const chunk = parseVector(best.embedding);

  console.log(`  chunk: ${snippet(best.content, 90)}\n`);
  console.log(`  ${'i'.padEnd(6)}${'question[i]'.padEnd(14)}${'chunk[i]'.padEnd(14)}product`);

  for (let index = 0; index < SHOWN_COORDINATES; index++) {
    const a = question[index] ?? 0;
    const b = chunk[index] ?? 0;

    console.log(`  ${String(index).padEnd(6)}${fixed(a, 5).padEnd(14)}${fixed(b, 5).padEnd(14)}${fixed(a * b, 6)}`);
  }

  console.log(`  …     (${question.length - SHOWN_COORDINATES} more coordinates)\n`);

  const product = dot(question, chunk);
  const questionNorm = norm(question);
  const chunkNorm = norm(chunk);
  const cosine = product / (questionNorm * chunkNorm);
  const { rows } = await client.query<{ cosine: number; dot: number }>(
    'SELECT 1 - ($1::vector <=> $2::vector) AS cosine, ($1::vector <#> $2::vector) * -1 AS dot',
    [toVector(question), best.embedding]
  );
  const pg = rows[0];

  console.log(`  dot product (sum of all ${question.length} products) = ${fixed(product, 6)}`);
  console.log(`  |question| = ${fixed(questionNorm, 6)}   |chunk| = ${fixed(chunkNorm, 6)}`);
  console.log(
    `  cosine = dot / (|question| · |chunk|) = ${fixed(product, 6)} / ${fixed(questionNorm * chunkNorm, 6)} = ${fixed(cosine, 6)}\n`
  );

  if (pg !== undefined) {
    console.log(`  pgvector: 1 - (a <=> b) = ${fixed(+pg.cosine, 6)}   -(a <#> b) = ${fixed(+pg.dot, 6)}`);
    check(Math.abs(+pg.cosine - cosine) < 1e-5, 'the cosine by hand equals 1 − (a <=> b) of pgvector');
    check(Math.abs(+pg.dot - product) < 1e-4, 'the dot product by hand equals −(a <#> b) of pgvector');
  }

  check(Math.abs(best.score - cosine) < 1e-5, `the score of the search (${fixed(best.score)}) is this cosine`);
};

/**
 * Step 3: lengths of the question vector and of stored vectors
 *
 * @param {Client} client
 * @param {readonly number[]} question
 * @param {number} modelId
 *
 * @returns {Promise<void>}
 */
const checkNorms = async (client: Client, question: readonly number[], modelId: number): Promise<void> => {
  section('3. Lengths of the vectors: normalized (length 1) means cosine = dot product');

  const { rows } = await client.query<{ min: number; max: number; avg: number; vectors: number }>(
    `SELECT min(n) AS min, max(n) AS max, avg(n) AS avg, count(*)::int AS vectors
     FROM (SELECT vector_norm(embedding) AS n FROM chunk_embeddings WHERE model_id = $1 LIMIT 1000) AS sample`,
    [modelId]
  );
  const stats = rows[0];
  const questionNorm = norm(question);

  console.log(`  question vector: length ${fixed(questionNorm, 6)}`);

  if (stats !== undefined && stats.vectors > 0) {
    console.log(
      `  stored vectors (sample of ${stats.vectors}): min ${fixed(+stats.min, 6)}, avg ${fixed(+stats.avg, 6)}, max ${fixed(+stats.max, 6)}`
    );

    const normalized = [questionNorm, +stats.min, +stats.max].every(value => Math.abs(value - 1) < NORM_TOLERANCE);

    note(
      normalized
        ? 'the model returns normalized vectors: the cosine is just the dot product'
        : 'the vectors are not normalized (for example, truncated to fewer dimensions without rescaling): the cosine divides by the lengths, so the search is unaffected, but cosine ≠ dot product'
    );
  }
};

/**
 * Prints a ranking of chunks
 *
 * @param {readonly INearestRow[]} rows
 * @param {number} top
 * @param {number | null} threshold
 *
 * @returns {void}
 */
const printRanking = (rows: readonly INearestRow[], top: number, threshold: number | null): void => {
  console.log(`  ${'#'.padEnd(4)}${'score'.padEnd(9)}${'lang'.padEnd(6)}${'file, page'.padEnd(34)}text`);

  rows.slice(0, top).forEach((row, index) => {
    const place = row.pageFrom === null ? row.sourceFile : `${row.sourceFile}, p. ${row.pageFrom}`;
    const mark = threshold !== null && row.score < threshold ? ' (below threshold)' : '';

    console.log(
      `  ${String(index + 1).padEnd(4)}${fixed(row.score).padEnd(9)}${(row.language ?? '—').padEnd(6)}${snippet(place, 32).padEnd(34)}${snippet(row.content, 50)}${mark}`
    );
  });
};

/**
 * Entry point
 *
 * @returns {Promise<void>}
 */
const main = async (): Promise<void> => {
  const options = readOptions();
  const config = readEmbeddingConfig();
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env in the repository root.');
  }

  const client = new Client({ connectionString });

  await client.connect();

  try {
    console.log(`Question: ${options.question}`);
    console.log(
      `Model:    ${config.provider}/${config.model}@${config.dims}${config.instruction ? ' (asymmetric: queries get an instruction)' : ''}`
    );

    const { model, iterativeScan } = await checkDimensions(client, config);

    if (model === undefined || model.vectors === 0) {
      return;
    }

    const workspaceId = await pickWorkspace(client, model.id, options.workspace);

    if (workspaceId === undefined) {
      check(false, 'no workspace has ready documents with this model');

      return;
    }

    console.log(
      `\nWorkspace: ${workspaceId}${options.workspace === undefined ? ' (the one with the most vectors; pass --workspace to choose)' : ''}`
    );

    const inputs = config.instruction ? [queryInput(config, options.question), options.question] : [options.question];
    const [withInstruction = [], plain] = await embed(config, inputs);
    const search = { modelId: model.id, dims: model.dims, workspaceId, category: options.category, iterativeScan };
    const { rows: nearest } = await findNearest(client, { ...search, vector: withInstruction });
    const [best] = nearest;

    if (best === undefined) {
      check(false, 'the search found nothing: wrong workspace or category?');

      return;
    }

    await checkCosine(client, withInstruction, best);
    await checkNorms(client, withInstruction, model.id);

    section(`4. Nearest chunks (what the search sees before rank fusion), top ${options.top} of ${nearest.length}`);
    console.log(
      config.instruction ? '  WITH the instruction (as the API searches):' : '  The model is symmetric: queries are embedded as they are'
    );
    printRanking(nearest, options.top, model.threshold);

    if (plain !== undefined) {
      const { rows: plainRows } = await findNearest(client, { ...search, vector: plain });

      console.log('\n  WITHOUT the instruction (the bare question):');
      printRanking(plainRows, options.top, model.threshold);
      note(
        `best score with the instruction ${fixed(best.score)}, without ${fixed(plainRows[0]?.score ?? 0)}; ` +
          'compare the order too: the instruction should lift the chunks that answer the question'
      );
    }

    if (model.threshold !== null) {
      note(
        best.score >= model.threshold
          ? `best score ${fixed(best.score)} ≥ threshold ${model.threshold}: the guardrail lets the question through`
          : `best score ${fixed(best.score)} < threshold ${model.threshold}: the API answers "not found" without calling the LLM`
      );
    }

    section('5. Does the query use the HNSW index? (EXPLAIN ANALYZE)');

    const { plan } = await findNearest(client, { ...search, vector: withInstruction, explain: true });
    const indexName = `chunk_embeddings_model_${model.id}_hnsw_idx`;

    const usesIndex = plan.some(line => line.includes(indexName));

    for (const line of plan.filter(row => /Scan|Limit|Sort|Execution Time|Rows Removed/.test(row))) {
      console.log(`  ${line.replaceAll(/'\[[^\]]*\]'/g, "'[…]'")}`);
    }

    console.log();
    note(
      usesIndex
        ? `the plan scans ${indexName}: approximate search over the HNSW graph`
        : `no ${indexName} in the plan: Postgres read the chunks of the workspace and sorted them exactly, ` +
            'cheaper than the index for a small workspace; it switches to the index as the table grows'
    );

    section(`6. Recall of HNSW: index vs exact full scan, top ${CANDIDATES}`);

    const { rows: exact } = await findNearest(client, { ...search, vector: withInstruction, exact: true });
    const found = new Set(nearest.map(row => row.id));
    const hits = exact.filter(row => found.has(row.id)).length;
    const recall = exact.length === 0 ? 1 : hits / exact.length;
    const sameBest = exact[0] !== undefined && Math.abs(exact[0].score - best.score) < 1e-6;

    console.log(`  exact nearest: ${exact.length}, also found by the index: ${hits}`);
    console.log(`  recall@${CANDIDATES} = ${hits} / ${exact.length} = ${(recall * 100).toFixed(1)}%`);
    check(nearest.length === exact.length, `the index returned as many rows as the full scan (${nearest.length} of ${exact.length})`);
    check(sameBest, `the best score is the same in both (${fixed(best.score)})`);

    if (!usesIndex) {
      note('both searches were exact here (no index in the plan), so 100% says nothing about HNSW yet');
    } else if (recall < 1) {
      note('missed neighbours: raise hnsw.ef_search, or m / ef_construction of the index');
    }

    if (nearest.length < exact.length && !iterativeScan) {
      note('fewer rows than asked: the index found 40 neighbours in the whole table and the workspace filter dropped the rest');
    }
  } finally {
    await client.end();
  }
};

try {
  await main();
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}

if (problems.length > 0) {
  console.log(`\n${problems.length} problem(s):`);
  problems.forEach(problem => console.log(`  ✘ ${problem}`));
  process.exitCode = 1;
} else if (process.exitCode !== 1) {
  console.log('\nAll checks passed');
}
