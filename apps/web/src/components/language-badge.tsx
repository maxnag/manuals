import type { ReactNode } from 'react';

import { languageName } from '../client/language-name';

/**
 * ISO 639-1 code as a small badge, with the language name on hover
 *
 * @param {{ code: string }} props
 *
 * @returns {ReactNode}
 */
export const LanguageBadge = ({ code }: Readonly<{ code: string }>): ReactNode => (
  <span
    title={languageName(code)}
    className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-xs uppercase text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
    {code}
  </span>
);
