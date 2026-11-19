'use client';

import type { ReactNode } from 'react';

import { CurrentUserIdContext } from '../hooks/use-current-user-id';

/**
 * Props of the current user provider
 */
interface ICurrentUserProviderProps {
  /**
   * Id of the signed-in user; empty without a session
   *
   * @var {string}
   */
  readonly userId: string;

  /**
   * The pages
   *
   * @var {ReactNode}
   */
  readonly children: ReactNode;
}

/**
 * Hands the id of the signed-in user from the server layout to client components, such as the chat history, which is
 * stored under it
 *
 * @param {ICurrentUserProviderProps} props
 *
 * @returns {ReactNode}
 */
export const CurrentUserProvider = ({ userId, children }: ICurrentUserProviderProps): ReactNode => (
  <CurrentUserIdContext value={userId}>{children}</CurrentUserIdContext>
);
