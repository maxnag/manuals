import type { NextConfig } from 'next';

/**
 * Next.js settings; the environment (the repository-root .env) is loaded by scripts/next.mts
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  agentRules: false
};

export default nextConfig;
