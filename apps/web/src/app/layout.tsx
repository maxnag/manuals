import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { SignOutButton } from '../components/sign-out-button';
import { getCurrentUser } from '../server/current-user';
import './globals.css';

/**
 * Title and description of every page
 */
export const metadata: Metadata = {
  title: 'Manuals',
  description: 'Ask a question about your manual: answers come only from the manual, with citations.'
};

/**
 * Page shell: header with navigation and the signed-in user; the sign-in pages get the bare header
 *
 * @param {{ children: ReactNode }} props
 *
 * @returns {Promise<ReactNode>}
 */
const RootLayout = async ({ children }: Readonly<{ children: ReactNode }>): Promise<ReactNode> => {
  const user = await getCurrentUser();

  return (
    <html lang="en">
      <body>
        <header className="border-b border-zinc-200 dark:border-zinc-800">
          <nav className="mx-auto flex max-w-4xl items-center gap-6 px-4 py-3 text-sm">
            <span className="font-semibold">Manuals</span>
            {user && (
              <>
                <Link href="/" className="hover:underline">
                  Chat
                </Link>
                <Link href="/documents" className="hover:underline">
                  My manuals
                </Link>
                <Link href="/settings" className="hover:underline">
                  Settings
                </Link>
                <span className="ml-auto text-zinc-600 dark:text-zinc-400">
                  {user.first_name} {user.last_name}
                </span>
                <SignOutButton />
              </>
            )}
          </nav>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
};

export default RootLayout;
