import type { ReactNode } from 'react';

import { languageName } from '../client/language-name';

/**
 * Props of a language badge
 */
interface ILanguageBadgeProps {
  /**
   * ISO 639-1 code
   *
   * @var {string}
   */
  readonly code: string;

  /**
   * Whose language it is, e.g. "Fragment language"; shown on hover and read by screen readers before the language name
   *
   * @var {string}
   */
  readonly subject?: string;
}

/**
 * ISO 639-1 code as a small badge, with the language name on hover, after whose language it is when that is given
 *
 * @param {ILanguageBadgeProps} props
 *
 * @returns {ReactNode}
 */
export const LanguageBadge = ({ code, subject }: ILanguageBadgeProps): ReactNode => {
  const description = subject ? `${subject}: ${languageName(code)}` : languageName(code);

  return (
    <span
      title={description}
      aria-label={description}
      className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-xs uppercase text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
      {code}
    </span>
  );
};
