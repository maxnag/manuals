import nextJest from 'next/jest.js';

/**
 * Jest through Next.js: SWC compiles TS/TSX like the app build, `server-only` becomes an empty module,
 * CSS imports are stubbed. Components run in jsdom; server code opts into Node with a `@jest-environment node` docblock.
 * A coverage run fails below the thresholds, so a file without tests does not slip in
 */
const createJestConfig = nextJest({ dir: import.meta.dirname });

export default createJestConfig({
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  testMatch: ['<rootDir>/src/**/*.spec.{ts,tsx}'],
  coverageDirectory: '<rootDir>/../../coverage/web',
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/**/*.spec.{ts,tsx}', '!src/app/layout.tsx'],
  coverageThreshold: { global: { statements: 95, lines: 95, functions: 95, branches: 90 } }
});
