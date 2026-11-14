import type { NextConfig } from 'next';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Version of the web app, the one of the whole monorepo (every package.json carries the same); Next runs from the
 * package directory, so the path is relative to the working directory
 */
const APP_VERSION = (JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { readonly version: string }).version;

/**
 * Next.js settings; the environment (the repository-root .env) is loaded by scripts/next.mts. APP_VERSION is inlined
 * at build time: the image carries the version it was built from, whatever its environment says
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  agentRules: false,
  env: { APP_VERSION }
};

export default nextConfig;
