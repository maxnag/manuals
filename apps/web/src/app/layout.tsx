import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import './globals.css';

/**
 * Title and description of every page
 */
export const metadata: Metadata = {
  title: 'Manuals',
  description: 'Ask a question about your manual: answers come only from the manual, with citations.'
};

/**
 * Page shell: header with navigation
 *
 * @param {{ children: ReactNode }} props
 *
 * @returns {ReactNode}
 */
const RootLayout = ({ children }: Readonly<{ children: ReactNode }>): ReactNode => (
  <html lang="en">
    <body>
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <nav className="mx-auto flex max-w-4xl items-center gap-6 px-4 py-3 text-sm">
          <span className="font-semibold">Manuals</span>
          <Link href="/" className="hover:underline">
            Chat
          </Link>
          <Link href="/documents" className="hover:underline">
            My manuals
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
    </body>
  </html>
);

export default RootLayout;
