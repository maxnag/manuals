import type { Metadata, Viewport } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { CurrentUserProvider } from '../components/current-user-provider';
import { SignOutButton } from '../components/sign-out-button';
import { DOCUMENTS_PATH, SETTINGS_PATH } from '../constants';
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
 * Viewport of every page: the layout width is the device width, and pinch zoom stays allowed — forbidding it
 * (maximum-scale, user-scalable=no) locks out readers who need larger text. viewport-fit stays "auto": the browser
 * keeps the page inside the safe area of a notched screen, so no element needs safe-area insets
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light dark'
};

/**
 * Page shell: header with navigation and the signed-in user, footer with the version; the sign-in pages get the bare header.
 * On a phone the header takes two rows — the name and Sign out, then the sections — and the user's name shows from
 * a tablet width; one row of everything is wider than a 360 px screen.
 * The body is at least as tall as the screen and the main part takes the free height, so the footer sits at the bottom
 * of a short page and right after the content of a long one, never over it. Browser extensions (Grammarly and the like)
 * add their own attributes to the body before React hydrates it, so the attribute check of the body alone is switched off;
 * it does not reach the elements inside
 *
 * @param {{ children: ReactNode }} props
 *
 * @returns {Promise<ReactNode>}
 */
const RootLayout = async ({ children }: Readonly<{ children: ReactNode }>): Promise<ReactNode> => {
  const user = await getCurrentUser();

  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col" suppressHydrationWarning>
        <header className="border-b border-zinc-200 dark:border-zinc-800">
          <nav className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-6 px-4 py-1 text-sm sm:py-2 md:px-6">
            <span className="py-2 font-semibold">Manuals</span>
            {user && (
              <>
                <div className="order-last flex w-full gap-6 sm:order-none sm:w-auto">
                  <Link href="/" className="py-2 hover:underline touch:py-2.5">
                    Chat
                  </Link>
                  <Link href={DOCUMENTS_PATH} className="py-2 hover:underline touch:py-2.5">
                    My manuals
                  </Link>
                  <Link href={SETTINGS_PATH} className="py-2 hover:underline touch:py-2.5">
                    Settings
                  </Link>
                </div>
                <div className="ml-auto flex min-w-0 items-center gap-6">
                  <span className="hidden truncate text-zinc-600 md:inline dark:text-zinc-400">
                    {user.first_name} {user.last_name}
                  </span>
                  <SignOutButton />
                </div>
              </>
            )}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 md:px-6">
          <CurrentUserProvider userId={user?.id ?? ''}>{children}</CurrentUserProvider>
        </main>
        <footer className="mx-auto w-full max-w-4xl px-4 pb-4 text-right text-xs text-zinc-400 md:px-6 dark:text-zinc-600">
          v{process.env.APP_VERSION}
        </footer>
      </body>
    </html>
  );
};

export default RootLayout;
