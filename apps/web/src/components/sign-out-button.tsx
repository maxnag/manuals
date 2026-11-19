'use client';

import { type ReactNode, useState } from 'react';

import { logout } from '../client/auth-api';
import { forgetChatHistories } from '../client/chat-history';
import { navigate } from '../client/navigate';
import { AUTH_LOGIN_PATH } from '../constants';

/**
 * Signs out: the BFF removes the session cookie, the chat history of the tab is forgotten, then the sign-in page is
 * loaded; there the proxy sends a browser that still has a cookie back home, so a failed sign-out is visible
 *
 * @returns {ReactNode}
 */
export const SignOutButton = (): ReactNode => {
  const [busy, setBusy] = useState(false);

  const signOut = async (): Promise<void> => {
    setBusy(true);

    try {
      await logout();
    } catch (error) {
      console.warn(`Sign-out failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    forgetChatHistories();
    navigate(AUTH_LOGIN_PATH);
  };

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void signOut()}
      className="shrink-0 py-2 text-zinc-500 hover:underline disabled:opacity-50 touch:py-2.5">
      Sign out
    </button>
  );
};
