/**
 * Pre-commit checks on staged files. lint-staged stashes unstaged changes first, so a partially staged file
 * is checked and formatted exactly as it will be committed. Type checking runs once for the whole workspace
 * (a function task receives no file list): ESLint with type information does not report compile errors.
 */
export default {
  '*.{js,mjs,cjs,ts,mts,tsx}': ['eslint --max-warnings=10 --no-warn-ignored', 'prettier --write'],
  '*.{json,yml,yaml}': 'prettier --write',
  '*.{ts,mts,tsx}': () => 'pnpm typecheck'
};
