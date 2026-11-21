'use client';

import type { ReactNode } from 'react';

import {
  CHAT_CATEGORY_MAX_LENGTH,
  DOCUMENT_CATEGORIES_MAX,
  DOCUMENT_SOURCE_FILE_MAX_LENGTH,
  DOCUMENT_UPLOAD_MAX_BYTES,
  type IDocument
} from '@manuals/shared';

import { UPLOAD_BYTES_IN_MB, UPLOAD_LANGUAGES_PATTERN } from '../constants';
import { useUploadForm } from '../hooks/use-upload-form';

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

  /**
   * Whether uploads need an API key the workspace has not stored; the form stays locked
   * @var {boolean}
   */
  readonly blocked?: boolean;
}

/**
 * PDF upload: a drop zone and the form fields of POST /api/documents. State, file checks and sending live in
 * useUploadForm
 *
 * @param {IUploadFormProps} props
 *
 * @returns {ReactNode}
 */
export const UploadForm = ({ categories, onUploaded, processing, blocked = false }: IUploadFormProps): ReactNode => {
  const { file, values, dragging, busy, locked, error, dropZone, pickFile, change, submit } = useUploadForm(
    processing,
    onUploaded,
    blocked
  );

  return (
    <form
      onSubmit={event => void submit(event)}
      className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <fieldset disabled={locked} className="group space-y-4">
        <label
          {...dropZone}
          className={`flex cursor-pointer flex-col group-disabled:cursor-not-allowed group-disabled:opacity-50 items-center justify-center rounded-lg border-2 border-dashed px-4 py-8 text-center text-sm transition-colors ${
            dragging ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/40' : 'border-zinc-300 hover:border-zinc-400 dark:border-zinc-700'
          }`}>
          <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={event => pickFile(event.target.files?.[0])} />
          {file ? (
            <span className="max-w-full font-medium wrap-anywhere">
              {file.name} <span className="whitespace-nowrap text-zinc-500">({(file.size / UPLOAD_BYTES_IN_MB).toFixed(1)} MB)</span>
            </span>
          ) : (
            <>
              <span className="font-medium">Drop a PDF manual here or click to choose</span>
              <span className="mt-1 text-zinc-500">Any language, up to {DOCUMENT_UPLOAD_MAX_BYTES / UPLOAD_BYTES_IN_MB} MB</span>
            </>
          )}
        </label>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            <span className="mb-1 block text-zinc-600 dark:text-zinc-400">Categories * (comma-separated)</span>
            <input
              required
              list="upload-categories"
              maxLength={(CHAT_CATEGORY_MAX_LENGTH + 2) * DOCUMENT_CATEGORIES_MAX}
              value={values.category}
              onChange={event => change('category', event.target.value)}
              placeholder="e.g. oven, kitchen"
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
              value={values.title}
              onChange={event => change('title', event.target.value)}
              placeholder="from the PDF when empty"
              className="w-full rounded border border-zinc-300 bg-transparent px-2 py-1.5 disabled:opacity-50 dark:border-zinc-700"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-zinc-600 dark:text-zinc-400">Languages to keep</span>
            <input
              pattern={UPLOAD_LANGUAGES_PATTERN}
              title="Comma-separated ISO 639-1 codes, e.g. en,de"
              value={values.languages}
              onChange={event => change('languages', event.target.value.toLowerCase())}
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
