import type { ReactNode } from 'react';

/**
 * Refusal of a whole form, announced to screen readers as soon as it appears
 *
 * @param {{ children: ReactNode }} props
 *
 * @returns {ReactNode}
 */
export const FormAlert = ({ children }: Readonly<{ children: ReactNode }>): ReactNode => (
  <p
    role="alert"
    className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
    {children}
  </p>
);
