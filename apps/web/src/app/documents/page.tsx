'use client';

import { type ReactNode, useMemo, useState } from 'react';
import useSWR from 'swr';

import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { request } from '../../client/request';
import { DocumentList } from '../../components/document-list';
import { UploadForm } from '../../components/upload-form';
import { DOCUMENTS_POLL_INTERVAL_MS } from '../../constants';

/**
 * Whether a document still changes on its own
 *
 * @param {IDocument} document
 *
 * @returns {boolean}
 */
const isInProgress = (document: IDocument): boolean =>
  document.status === DocumentStatusEnum.PENDING || document.status === DocumentStatusEnum.PROCESSING;

/**
 * "My manuals": upload, processing state and delete. The list is polled while a document is queued or processing:
 * every response decides whether to keep polling, and an upload starts it. The upload form keeps its fields while
 * its manual is processed; it is recreated empty (a new key) once the manual is ready, and kept for a retry if it failed
 *
 * @returns {ReactNode}
 */
const DocumentsPage = (): ReactNode => {
  const [polling, setPolling] = useState(false);
  const [uploadedId, setUploadedId] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const {
    data: documents,
    error,
    isLoading,
    mutate
  } = useSWR<readonly IDocument[], Error>('documents', request, {
    refreshInterval: polling ? DOCUMENTS_POLL_INTERVAL_MS : 0,
    onSuccess: list => {
      setPolling(list.some(isInProgress));

      const uploaded = list.find(document => document.id === uploadedId);

      if (uploaded && !isInProgress(uploaded)) {
        setUploadedId(null);

        if (uploaded.status === DocumentStatusEnum.READY) {
          setFormKey(key => key + 1);
        }
      }
    }
  });

  const categories = useMemo(
    () => [...new Set((documents ?? []).map(document => document.category))].sort((left, right) => left.localeCompare(right)),
    [documents]
  );

  const onUploaded = (uploaded: IDocument): void => {
    if (uploaded.status === DocumentStatusEnum.READY) {
      setFormKey(key => key + 1);
    } else {
      setUploadedId(uploaded.id);
      setPolling(true);
    }

    void mutate(current => [uploaded, ...(current ?? []).filter(document => document.id !== uploaded.id)], { revalidate: false });
  };

  const onDelete = async (id: string): Promise<void> => {
    await request<void>(`documents/${id}`, { method: 'DELETE' });
    await mutate(current => (current ?? []).filter(document => document.id !== id), { revalidate: false });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">My manuals</h1>
        <p className="text-sm text-zinc-500">Visible only to this browser session. Answers in the chat come only from these manuals.</p>
      </div>

      <UploadForm key={formKey} categories={categories} onUploaded={onUploaded} processing={documents?.find(isInProgress)} />

      {error && (
        <div className="flex items-center gap-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span>{error.message}</span>
          <button type="button" onClick={() => void mutate()} className="underline">
            Retry
          </button>
        </div>
      )}

      {isLoading && <p className="text-sm text-zinc-500">Loading…</p>}
      {documents?.length === 0 && <p className="text-sm text-zinc-500">No manuals yet — upload a PDF to start asking questions.</p>}
      {documents && documents.length > 0 && <DocumentList documents={documents} onDelete={onDelete} />}
    </div>
  );
};

export default DocumentsPage;
