'use client';

import type { ReactNode } from 'react';

import { DocumentList } from '../../components/document-list';
import { KeyRequiredBanner } from '../../components/key-required-banner';
import { UploadForm } from '../../components/upload-form';
import { useDocuments } from '../../hooks/use-documents';
import { useProviderSettings } from '../../hooks/use-provider-settings';

/**
 * "My manuals": upload, processing state, categories and delete; the list, its polling and the form reset live in useDocuments
 *
 * @returns {ReactNode}
 */
const DocumentsPage = (): ReactNode => {
  const { documents, error, isLoading, processing, uploadFormKey, onUploaded, updateCategories, remove, retry } = useDocuments();
  const { keyRequired } = useProviderSettings();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">My manuals</h1>
        <p className="text-sm text-zinc-500">Visible only to your account. Answers in the chat come only from these manuals.</p>
      </div>

      {keyRequired && <KeyRequiredBanner action="upload manuals" />}

      <UploadForm key={uploadFormKey} onUploaded={onUploaded} processing={processing} blocked={keyRequired} />

      {error && (
        <div className="flex items-center gap-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span>{error.message}</span>
          <button type="button" onClick={retry} className="underline">
            Retry
          </button>
        </div>
      )}

      {isLoading && <p className="text-sm text-zinc-500">Loading…</p>}
      {documents?.length === 0 && <p className="text-sm text-zinc-500">No manuals yet — upload a PDF to start asking questions.</p>}
      {documents && documents.length > 0 && <DocumentList documents={documents} onUpdateCategories={updateCategories} onDelete={remove} />}
    </div>
  );
};

export default DocumentsPage;
