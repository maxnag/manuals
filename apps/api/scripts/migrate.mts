/**
 * Minimal SQL migration runner, executed by Node's built-in TypeScript type stripping without a build step:
 * `node --env-file-if-exists=../../.env scripts/migrate.mts [--test]`.
 *
 * Applies db/migrations/*.sql in lexical order, each file in its own transaction, and records the file name
 * with its sha256 checksum in schema_migrations. An applied migration whose file has changed is an error —
 * migrations are append-only. A Postgres advisory lock keeps two runners from migrating at the same time.
 */
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';

/**
 * Directory with the SQL migrations
 */
const MIGRATIONS_DIR = path.resolve(import.meta.dirname, '../db/migrations');

/**
 * Key of the advisory lock held while migrating
 */
const LOCK_KEY = 'manuals:migrations';

/**
 * Reads every applied migration with its checksum
 *
 * @param {Client} client
 *
 * @returns {Promise<Map<string, string>>}
 */
const readAppliedMigrations = async (client: Client): Promise<Map<string, string>> => {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT        PRIMARY KEY,
      checksum   TEXT        NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);

  const { rows } = await client.query<{ name: string; checksum: string }>('SELECT name, checksum FROM schema_migrations');

  return new Map(rows.map(row => [row.name, row.checksum]));
};

/**
 * Applies one migration and records it, in a single transaction
 *
 * @param {Client} client
 * @param {string} file
 * @param {string} sql
 * @param {string} checksum
 *
 * @throws {Error} If the migration fails; the transaction is rolled back
 *
 * @returns {Promise<void>}
 */
const applyMigration = async (client: Client, file: string, sql: string, checksum: string): Promise<void> => {
  await client.query('BEGIN');

  try {
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [file, checksum]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
  }
};

/**
 * Applies every pending migration
 *
 * @param {Client} client
 *
 * @throws {Error} If an applied migration was modified or a pending one fails
 *
 * @returns {Promise<number>} Number of migrations applied now
 */
const migrate = async (client: Client): Promise<number> => {
  await client.query('SELECT pg_advisory_lock(hashtext($1))', [LOCK_KEY]);

  const applied = await readAppliedMigrations(client);
  const files = (await readdir(MIGRATIONS_DIR)).filter(file => file.endsWith('.sql')).sort((a, b) => a.localeCompare(b));
  let appliedNow = 0;

  for (const file of files) {
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const knownChecksum = applied.get(file);

    if (knownChecksum === undefined) {
      await applyMigration(client, file, sql, checksum);
      console.log(`  applied ${file}`);
      appliedNow++;
    } else if (knownChecksum !== checksum) {
      throw new Error(`Migration ${file} was modified after it had been applied. Add a new migration instead.`);
    }
  }

  return appliedNow;
};

const useTestDB = process.argv.includes('--test');
const envVar = useTestDB ? 'DATABASE_URL_TEST' : 'DATABASE_URL';
const connectionString = process.env[envVar];

if (!connectionString) {
  console.error(`${envVar} is not set. Copy .env.example to .env in the repository root.`);
  process.exit(1);
}

const client = new Client({ connectionString });

await client.connect();

try {
  const appliedNow = await migrate(client);

  console.log(appliedNow > 0 ? `${envVar}: ${appliedNow} migration(s) applied` : `${envVar}: up to date`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
} finally {
  await client.end();
}
