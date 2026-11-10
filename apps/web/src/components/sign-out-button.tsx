'use client';

import { type ReactNode, useState } from 'react';

import { navigate } from '../client/navigate';
import { request } from '../client/request';
import { AUTH_LOGIN_PATH } from '../constants';

/**
 * Signs out: the BFF removes the session cookie, then the sign-in page is loaded; there the proxy sends a browser
 * that still has a cookie back home, so a failed sign-out is visible
 *
 * @returns {ReactNode}
 */
export const SignOutButton = (): ReactNode => {
  const [busy, setBusy] = useState(false);

  const signOut = async (): Promise<void> => {
    setBusy(true);

    try {
      await request<undefined>('auth/logout', { method: 'POST' });
    } catch (error) {
      console.warn(`Sign-out failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    navigate(AUTH_LOGIN_PATH);
  };

  return (
    <button type="button" disabled={busy} onClick={() => void signOut()} className="text-zinc-500 hover:underline disabled:opacity-50">
      Sign out
    </button>
  );
};
