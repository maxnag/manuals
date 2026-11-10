'use client';

import { type DragEvent, type ReactNode, type SubmitEvent, useState } from 'react';

import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_SOURCE_FILE_MAX_LENGTH, DOCUMENT_UPLOAD_MAX_BYTES, type IDocument } from '@manuals/shared';

import { request } from '../client/request';
import { UPLOAD_LANGUAGES_PATTERN } from '../constants';

/**
 * Bytes in a megabyte, for messages
 */
const BYTES_IN_MB = 1024 * 1024;

/**
 * Props of the upload form
 */
interface IUploadFormProps {
  /**
   * Categories the workspace already has, suggested in the category field
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * Called with the accepted document; it is processed in the background
   *
   * @var {(document: IDocument) => void}
   */
  readonly onUploaded: (document: IDocument) => void;

  /**
   * A manual that is still queued or processing; the form stays locked until it is done, so manuals go one at a time
   *
   * @var {IDocument | undefined}
   */
  readonly processing: IDocument | undefined;
}

/**
 * Why a file cannot be uploaded; null when it can
 *
 * @param {File} file
 *
 * @returns {string | null}
 */
const validateFile = (file: File): string | null => {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return 'Only PDF files can be uploaded';
  }

  if (file.size > DOCUMENT_UPLOAD_MAX_BYTES) {
    return `The file is larger than ${DOCUMENT_UPLOAD_MAX_BYTES / BYTES_IN_MB} MB`;
  }

  return null;
};

/**
 * PDF upload: a drop zone and the form fields of POST /api/documents. The whole form is locked while a file is being
 * sent or a manual is still processing; it keeps its fields after sending, and the page resets it by recreating it
 *
 * @param {IUploadFormProps} props
 *
 * @returns {ReactNode}
 */
export const UploadForm = ({ categories, onUploaded, processing }: IUploadFormProps): ReactNode => {
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState('');
  const [title, setTitle] = useState('');
  const [languages, setLanguages] = useState('');
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = busy || processing !== undefined;

  const pickFile = (picked: File | undefined): void => {
    if (!picked) {
      return;
    }

    const problem = validateFile(picked);

    setError(problem);
    setFile(problem ? null : picked);
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>): void => {
    event.preventDefault();
    setDragging(false);

    if (!locked) {
      pickFile(event.dataTransfer.files[0]);
    }
  };

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();

    if (!file) {
      setError('Choose a PDF first');

      return;
    }

    const formData = new FormData();

    formData.append('file', file);
    formData.append('category', category.trim());

    if (title.trim()) {
      formData.append('title', title.trim());
    }

    if (languages.trim()) {
      formData.append('languages', languages.trim());
    }

    setBusy(true);
    setError(null);

    try {
      onUploaded(await request<IDocument>('documents', { method: 'POST', body: formData }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={event => void onSubmit(event)}
      className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <fieldset disabled={locked} className="group space-y-4">
        <label
          onDragOver={event => {
            event.preventDefault();
            setDragging(!locked);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex cursor-pointer flex-col group-disabled:cursor-not-allowed group-disabled:opacity-50 items-center justify-center rounded-lg border-2 border-dashed px-4 py-8 text-center text-sm transition-colors ${
            dragging ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40' : 'border-zinc-300 hover:border-zinc-400 dark:border-zinc-700'
          }`}>
          <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={event => pickFile(event.target.files?.[0])} />
          {file ? (
            <span className="font-medium">
              {file.name} <span className="text-zinc-500">({(file.size / BYTES_IN_MB).toFixed(1)} MB)</span>
            </span>
          ) : (
            <>
              <span className="font-medium">Drop a PDF manual here or click to choose</span>
              <span className="mt-1 text-zinc-500">Any language, up to {DOCUMENT_UPLOAD_MAX_BYTES / BYTES_IN_MB} MB</span>
            </>
          )}
        </label>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            <span className="mb-1 block text-zinc-600 dark:text-zinc-400">Category *</span>
            <input
              required
              list="upload-categories"
              maxLength={CHAT_CATEGORY_MAX_LENGTH}
              value={category}
              onChange={event => setCategory(event.target.value)}
              placeholder="e.g. washing_machine"
              className="w-full rounded border border-zinc-300 bg-transparent px-2 py-1.5 disabled:opacity-50 dark:border-zinc-700"
            />
            <datalist id="upload-categories">
              {categories.map(name => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-zinc-600 dark:text-zinc-400">Title</span>
            <input
              maxLength={DOCUMENT_SOURCE_FILE_MAX_LENGTH}
              value={title}
              onChange={event => setTitle(event.target.value)}
              placeholder="from the PDF when empty"
              className="w-full rounded border border-zinc-300 bg-transparent px-2 py-1.5 disabled:opacity-50 dark:border-zinc-700"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-zinc-600 dark:text-zinc-400">Languages to keep</span>
            <input
              pattern={UPLOAD_LANGUAGES_PATTERN}
              title="Comma-separated ISO 639-1 codes, e.g. en,de"
              value={languages}
              onChange={event => setLanguages(event.target.value.toLowerCase())}
              placeholder="all when empty, e.g. en,de"
              className="w-full rounded border border-zinc-300 bg-transparent px-2 py-1.5 disabled:opacity-50 dark:border-zinc-700"
            />
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={busy || !file}
            className="rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
            {busy ? 'Uploading…' : 'Upload'}
          </button>
          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
          {processing && !busy && (
            <p className="text-sm text-zinc-500">
              Wait until “{processing.title ?? processing.source_file}” is processed — manuals are uploaded one at a time
            </p>
          )}
        </div>
      </fieldset>
    </form>
  );
};
