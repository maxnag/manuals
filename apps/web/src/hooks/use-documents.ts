import { useMemo, useState } from 'react';
import useSWR from 'swr';

import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { isDocumentInProgress } from '../client/document-progress';
import { deleteDocument, listDocuments } from '../client/documents-api';
import { DOCUMENTS_CACHE_KEY, DOCUMENTS_POLL_INTERVAL_MS } from '../constants';
import type { IDocumentsState } from '../interfaces/documents-state.interface';

/**
 * Manuals of the workspace, polled while one is queued or processing: every response decides whether to keep polling,
 * and an upload starts it. The upload form keeps its fields while its manual is processed; it is recreated empty once
 * the manual is ready, and kept for a retry if processing failed
 *
 * @returns {IDocumentsState}
 */
export const useDocuments = (): IDocumentsState => {
  const [polling, setPolling] = useState(false);
  const [uploadedId, setUploadedId] = useState<string | null>(null);
  const [uploadFormKey, setUploadFormKey] = useState(0);
  const {
    data: documents,
    error,
    isLoading,
    mutate
  } = useSWR<readonly IDocument[], Error>(DOCUMENTS_CACHE_KEY, listDocuments, {
    refreshInterval: polling ? DOCUMENTS_POLL_INTERVAL_MS : 0,
    onSuccess: list => {
      setPolling(list.some(isDocumentInProgress));

      const uploaded = list.find(document => document.id === uploadedId);

      if (uploaded && !isDocumentInProgress(uploaded)) {
        setUploadedId(null);

        if (uploaded.status === DocumentStatusEnum.READY) {
          setUploadFormKey(key => key + 1);
        }
      }
    }
  });

  const categories = useMemo(
    () => [...new Set((documents ?? []).flatMap(document => document.categories))].sort((left, right) => left.localeCompare(right)),
    [documents]
  );

  const onUploaded = (uploaded: IDocument): void => {
    if (uploaded.status === DocumentStatusEnum.READY) {
      setUploadFormKey(key => key + 1);
    } else {
      setUploadedId(uploaded.id);
      setPolling(true);
    }

    void mutate(current => [uploaded, ...(current ?? []).filter(document => document.id !== uploaded.id)], { revalidate: false });
  };

  const remove = async (id: string): Promise<void> => {
    await deleteDocument(id);
    await mutate(current => (current ?? []).filter(document => document.id !== id), { revalidate: false });
  };

  return {
    documents,
    error,
    isLoading,
    categories,
    processing: documents?.find(isDocumentInProgress),
    uploadFormKey,
    onUploaded,
    remove,
    retry: () => void mutate()
  };
};
