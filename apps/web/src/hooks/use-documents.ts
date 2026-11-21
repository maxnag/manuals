import { useState } from 'react';
import useSWR from 'swr';

import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { isDocumentInProgress } from '../client/document-progress';
import { deleteDocument, listDocuments, updateDocument } from '../client/documents-api';
import { DOCUMENTS_CACHE_KEY, DOCUMENTS_POLL_INTERVAL_MS } from '../constants';
import type { IDocumentsState } from '../interfaces/documents-state.interface';
import { useRevalidateCategories } from './use-categories';

/**
 * Manuals of the workspace, polled while one is queued or processing: every response decides whether to keep polling,
 * and an upload starts it. The upload form keeps its fields while its manual is processed; it is recreated empty once
 * the manual is ready, and kept for a retry if processing failed. An upload, a change of categories and a delete change
 * the categories and their numbers, so every cached category list is read again
 *
 * @returns {IDocumentsState}
 */
export const useDocuments = (): IDocumentsState => {
  const [polling, setPolling] = useState(false);
  const [uploadedId, setUploadedId] = useState<string | null>(null);
  const [uploadFormKey, setUploadFormKey] = useState(0);
  const revalidateCategories = useRevalidateCategories();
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

  const onUploaded = (uploaded: IDocument): void => {
    if (uploaded.status === DocumentStatusEnum.READY) {
      setUploadFormKey(key => key + 1);
    } else {
      setUploadedId(uploaded.id);
      setPolling(true);
    }

    void mutate(current => [uploaded, ...(current ?? []).filter(document => document.id !== uploaded.id)], { revalidate: false });
    void revalidateCategories();
  };

  const updateCategories = async (id: string, categories: readonly string[]): Promise<void> => {
    const updated = await updateDocument(id, { categories });

    await mutate(current => (current ?? []).map(document => (document.id === id ? updated : document)), { revalidate: false });
    await revalidateCategories();
  };

  const remove = async (id: string): Promise<void> => {
    await deleteDocument(id);
    await mutate(current => (current ?? []).filter(document => document.id !== id), { revalidate: false });
    await revalidateCategories();
  };

  return {
    documents,
    error,
    isLoading,
    processing: documents?.find(isDocumentInProgress),
    uploadFormKey,
    onUploaded,
    updateCategories,
    remove,
    retry: () => void mutate()
  };
};
