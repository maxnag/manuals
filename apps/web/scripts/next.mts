/**
 * Runs the Next.js CLI with the repository-root .env, executed by Node's built-in TypeScript type stripping without
 * a build step: `node scripts/next.mts dev|build|start`.
 *
 * The .env is the same file the API reads; variables already set in the environment win over it. It is loaded here,
 * not with `node --env-file-if-exists`: `next dev` restarts itself in a child process and passes the parent's Node
 * flags through NODE_OPTIONS, which refuses that flag. Next.js cannot take its port from an env file either: it binds
 * the port before reading one, and it only knows the generic PORT, which next to API_PORT in a shared .env would be
 * ambiguous. So WEB_PORT is copied to PORT, and the CLI runs in this very process.
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The repository-root .env; optional, like the API's
 */
const ROOT_ENV_FILE = resolve(import.meta.dirname, '../../../.env');

/**
 * Port of the web app when WEB_PORT is not set; next to the API's 3001, away from the 3000 most dev servers take
 */
const WEB_PORT_DEFAULT = '3002';

if (existsSync(ROOT_ENV_FILE)) {
  process.loadEnvFile(ROOT_ENV_FILE);
}

process.env['PORT'] = process.env['WEB_PORT'] || WEB_PORT_DEFAULT;

await import('next/dist/bin/next');
