'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';

import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { documentPlacePath } from '../client/document-link';
import { isDocumentInProgress } from '../client/document-progress';
import { DocumentCategoriesEditor } from './document-categories-editor';
import { LanguageBadge } from './language-badge';
import { StatusBadge } from './status-badge';

/**
 * Props of the document list
 */
interface IDocumentListProps {
  /**
   * Manuals of the workspace, the newest first
   *
   * @var {IDocument[]}
   */
  readonly documents: readonly IDocument[];

  /**
   * Gives a manual new categories; rejects with a message when the API refuses
   *
   * @var {(id: string, categories: readonly string[]) => Promise<void>}
   */
  readonly onUpdateCategories: (id: string, categories: readonly string[]) => Promise<void>;

  /**
   * Deletes a manual; rejects with a message when the API refuses
   *
   * @var {(id: string) => Promise<void>}
   */
  readonly onDelete: (id: string) => Promise<void>;
}

/**
 * Props of one row
 */
interface IDocumentRowProps {
  /**
   * Document of the row
   *
   * @var {IDocument}
   */
  readonly document: IDocument;

  /**
   * Gives a document new categories by id
   *
   * @var {(id: string, categories: readonly string[]) => Promise<void>}
   */
  readonly onUpdateCategories: (id: string, categories: readonly string[]) => Promise<void>;

  /**
   * Deletes a document by id
   *
   * @var {(id: string) => Promise<void>}
   */
  readonly onDelete: (id: string) => Promise<void>;
}

/**
 * One manual: what it is, its state, its categories with Edit, Open for a manual whose file is readable, and a two-step
 * delete (no browser confirm dialog). Neither categories nor the manual change while it is processed. A file name
 * without spaces breaks anywhere, so it never widens a phone screen
 *
 * @param {IDocumentRowProps} props
 *
 * @returns {ReactNode}
 */
const DocumentRow = ({ document, onUpdateCategories, onDelete }: IDocumentRowProps): ReactNode => {
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inProgress = isDocumentInProgress(document);

  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(null);

    try {
      await onDelete(document.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Delete failed');
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 truncate font-medium">{document.title ?? document.source_file}</span>
          <StatusBadge status={document.status} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
          <span className="min-w-0 wrap-anywhere">{document.source_file}</span>
          {document.categories.map(name => (
            <span key={name} className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">
              {name}
            </span>
          ))}
          {!editing && (
            <button
              type="button"
              disabled={inProgress}
              title={inProgress ? 'Can be changed when processing ends' : undefined}
              onClick={() => setEditing(true)}
              className="rounded px-1 underline-offset-2 hover:text-zinc-800 hover:underline disabled:opacity-40 disabled:hover:no-underline touch:py-1 dark:hover:text-zinc-200">
              Edit categories
            </button>
          )}
          {document.languages.map(code => (
            <LanguageBadge key={code} code={code} subject="Manual language" />
          ))}
          {document.page_count !== null && <span>{document.page_count} pages</span>}
          {document.chunk_count > 0 && <span>{document.chunk_count} chunks</span>}
        </div>
        {editing && (
          <DocumentCategoriesEditor
            categories={document.categories}
            onSave={categories => onUpdateCategories(document.id, categories)}
            onClose={() => setEditing(false)}
          />
        )}
        {document.status === DocumentStatusEnum.FAILED && document.error && (
          <p className="text-xs text-red-600 dark:text-red-400">{document.error}</p>
        )}
        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
      <div className="flex shrink-0 gap-2 text-sm">
        {document.status === DocumentStatusEnum.READY && !confirming && (
          <Link
            href={documentPlacePath(document.id, null, false)}
            className="rounded border border-zinc-300 px-3 py-1 hover:bg-zinc-100 touch:py-2 dark:border-zinc-700 dark:hover:bg-zinc-800">
            Open
          </Link>
        )}
        {confirming ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void remove()}
              className="rounded bg-red-600 px-3 py-1 text-white disabled:opacity-40 touch:py-2">
              {busy ? 'Deleting…' : 'Delete'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="rounded px-3 py-1 hover:underline touch:py-2">
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={inProgress}
            title={inProgress ? 'Can be deleted when processing ends' : undefined}
            onClick={() => setConfirming(true)}
            className="rounded px-3 py-1 text-zinc-500 hover:text-red-600 disabled:opacity-40 disabled:hover:text-zinc-500 touch:py-2">
            Delete
          </button>
        )}
      </div>
    </li>
  );
};

/**
 * Manuals of the workspace with their processing state
 *
 * @param {IDocumentListProps} props
 *
 * @returns {ReactNode}
 */
export const DocumentList = ({ documents, onUpdateCategories, onDelete }: IDocumentListProps): ReactNode => (
  <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
    {documents.map(document => (
      <DocumentRow key={document.id} document={document} onUpdateCategories={onUpdateCategories} onDelete={onDelete} />
    ))}
  </ul>
);
