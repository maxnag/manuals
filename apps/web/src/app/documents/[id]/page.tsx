'use client';

import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { type MouseEvent, type ReactNode, useCallback, useState } from 'react';
import useSWR from 'swr';

import type { IDocument } from '@manuals/shared';

import { documentFormat } from '../../../client/document-format';
import { documentDownloadPath, documentPlacePath, requestedPlace } from '../../../client/document-link';
import { readDocument } from '../../../client/documents-api';
import { RequestError } from '../../../client/request-error';
import { DocumentViewer } from '../../../components/document-viewer';
import { LanguageBadge } from '../../../components/language-badge';
import { AUTH_HOME_PATH, DOCUMENTS_PATH, DOCUMENT_FROM_CHAT, DOCUMENT_FROM_PARAM } from '../../../constants';
import type { IDocumentPlace } from '../../../interfaces/document-viewer.interface';

/**
 * A manual, opened at the place a citation names: /documents/{id}?page=14, or ?section=… for a format without pages.
 * The viewer is chosen by the format of the file (documentViewer); this page knows no format: it shows what the
 * manual is, keeps the place in view in the address and gives the viewer the way back. A format without a viewer is
 * offered for download. The place is kept with history.replaceState, without a navigation: a reload or a shared link
 * opens the same place, and Back leaves the manual instead of paging back through it. The viewer shows the way back
 * where it stays at hand, such as its sticky toolbar.
 * It is one link: opened from the chat (?from=chat), a plain click steps back in the history, as the browser's own Back
 * and a swipe do, so the chat and the manual do not pile up in the history; a click with a modifier key still opens
 * the chat at its address in a new tab. Opened from a link, it goes to the list of manuals, since Back would leave the
 * site. On a phone only the arrow shows, its accessible name says where it goes
 *
 * @returns {ReactNode}
 */
const DocumentPage = (): ReactNode => {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const fromChat = searchParams.get(DOCUMENT_FROM_PARAM) === DOCUMENT_FROM_CHAT;
  const [initialPlace] = useState(() => requestedPlace(searchParams));
  const { data: document, error } = useSWR<IDocument, Error>(`documents/${id}`, async () => readDocument(id));
  const notFound = error instanceof RequestError && (error.status === 404 || error.status === 400);

  const keepPlace = useCallback(
    (place: IDocumentPlace): void => window.history.replaceState(null, '', documentPlacePath(id, place, fromChat)),
    [id, fromChat]
  );

  const backToChat = (event: MouseEvent<HTMLAnchorElement>): void => {
    const plainClick = event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

    if (fromChat && plainClick && window.history.length > 1) {
      event.preventDefault();
      router.back();
    }
  };

  const back = (
    <Link
      href={fromChat ? AUTH_HOME_PATH : DOCUMENTS_PATH}
      onClick={backToChat}
      aria-label={fromChat ? 'Back to chat' : 'Back to my manuals'}
      className="group inline-flex h-10 shrink-0 items-center gap-1 rounded px-2 text-sm text-zinc-600 hover:text-zinc-950 short:h-8 dark:text-zinc-400 dark:hover:text-white">
      <span aria-hidden="true" className="inline-block transition-transform motion-safe:group-hover:-translate-x-0.5">
        ←
      </span>
      <span className="hidden underline-offset-4 group-hover:underline sm:inline">{fromChat ? 'Chat' : 'My manuals'}</span>
    </Link>
  );

  if (notFound) {
    return (
      <div className="space-y-2 py-12 text-center">
        <h1 className="text-xl font-semibold">Manual not found</h1>
        <p className="text-sm text-zinc-500">It may have been deleted, or the link is wrong.</p>
        <Link href={DOCUMENTS_PATH} className="inline-block py-2 text-sm underline">
          My manuals
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
        {document && (
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <div className="min-w-0 flex-1 space-y-1">
              <h1 className="text-xl font-semibold wrap-anywhere">{document.title ?? document.source_file}</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                <span className="wrap-anywhere">{document.source_file}</span>
                {document.categories.map(name => (
                  <span key={name} className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">
                    {name}
                  </span>
                ))}
                {document.languages.map(code => (
                  <LanguageBadge key={code} code={code} subject="Manual language" />
                ))}
                {document.page_count !== null && <span>{document.page_count} pages</span>}
              </div>
            </div>
            <a
              href={documentDownloadPath(id)}
              className="shrink-0 rounded border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 touch:py-2 dark:border-zinc-700 dark:hover:bg-zinc-800">
              Download
            </a>
          </div>
        )}
      </div>

      {document && (
        <DocumentViewer
          key={id}
          format={documentFormat(document.source_file)}
          document={document}
          place={initialPlace}
          back={back}
          onPlaceChange={keepPlace}
          unsupported={
            <div className="space-y-2">
              {back}
              <p className="text-sm text-zinc-500">This format cannot be shown here yet; download the file to read it.</p>
            </div>
          }
        />
      )}
      {!document && !error && <p className="text-sm text-zinc-500 motion-safe:animate-pulse">Opening the manual…</p>}
    </div>
  );
};

export default DocumentPage;
