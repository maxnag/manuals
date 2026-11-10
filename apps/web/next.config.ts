import { loadEnvConfig } from '@next/env';
import type { NextConfig } from 'next';
import { resolve } from 'node:path';

loadEnvConfig(resolve(import.meta.dirname, '../..'));

/**
 * The web app reads the repository-root .env, the same file the API reads, so one file configures the monorepo
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  agentRules: false
};

export default nextConfig;
