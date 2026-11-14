import type { ReactNode } from 'react';

/**
 * Props of the auth card
 */
interface IAuthCardProps {
  /**
   * Heading of the card
   *
   * @var {string}
   */
  readonly title: string;

  /**
   * Content under the heading
   *
   * @var {ReactNode}
   */
  readonly children: ReactNode;
}

/**
 * Narrow centred card of the pages around signing in: the password reset pages, in the look of the sign-in form
 *
 * @param {IAuthCardProps} props
 *
 * @returns {ReactNode}
 */
export const AuthCard = ({ title, children }: IAuthCardProps): ReactNode => (
  <section className="mx-auto max-w-sm rounded-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
    <h1 className="mb-4 text-lg font-semibold">{title}</h1>
    {children}
  </section>
);
