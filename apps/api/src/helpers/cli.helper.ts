import path from 'node:path';

/**
 * Resolves a path given on the command line against the directory pnpm was started from
 *
 * @param {string} target
 *
 * @returns {string}
 */
export const fromCaller = (target: string): string => path.resolve(process.env.INIT_CWD ?? process.cwd(), target);

/**
 * Arguments without the leading "--" that `pnpm <script> -- --flag` passes through (once per pnpm level)
 *
 * @param {string[]} args
 *
 * @returns {string[]}
 */
export const withoutSeparator = (args: readonly string[]): string[] => {
  const rest = [...args];

  while (rest[0] === '--') {
    rest.shift();
  }

  return rest;
};
