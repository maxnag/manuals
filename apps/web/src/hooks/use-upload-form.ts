import { type DragEvent, type SubmitEvent, useState } from 'react';

import type { IDocument } from '@manuals/shared';

import { categoriesToSend } from '../client/category-rank';
import { uploadDocument } from '../client/documents-api';
import { validateUploadFile } from '../client/upload-validation';
import type { IUploadFormState, UploadFieldType } from '../interfaces/upload-form.interface';
import { useCategories } from './use-categories';

/**
 * Text of every field of a fresh form
 */
const EMPTY_VALUES: Readonly<Record<UploadFieldType, string>> = { title: '', languages: '' };

/**
 * State of the PDF upload form: the form is locked while a file is being sent or a manual is still processing, so
 * manuals go one at a time, and while the workspace needs an API key it has not stored; it keeps its fields after
 * sending, and the page resets it by recreating it. Every category of the workspace is read to recognize a typed name
 *
 * @param {IDocument | undefined} processing A manual that is still queued or processing
 * @param {(document: IDocument) => void} onUploaded Called with the accepted document
 * @param {boolean} blocked Whether uploads need an API key the workspace has not stored
 *
 * @returns {IUploadFormState}
 */
export const useUploadForm = (
  processing: IDocument | undefined,
  onUploaded: (document: IDocument) => void,
  blocked = false
): IUploadFormState => {
  const [file, setFile] = useState<File | null>(null);
  const [values, setValues] = useState(EMPTY_VALUES);
  const [categories, setCategories] = useState<readonly string[]>([]);
  const [categoryQuery, setCategoryQuery] = useState('');
  const { categories: known } = useCategories();
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = busy || processing !== undefined || blocked;

  const pickFile = (picked: File | undefined): void => {
    if (!picked) {
      return;
    }

    const problem = validateUploadFile(picked);

    setError(problem);
    setFile(problem ? null : picked);
  };

  const dropZone = {
    onDragOver: (event: DragEvent<HTMLLabelElement>): void => {
      event.preventDefault();
      setDragging(!locked);
    },
    onDragLeave: (): void => setDragging(false),
    onDrop: (event: DragEvent<HTMLLabelElement>): void => {
      event.preventDefault();
      setDragging(false);

      if (!locked) {
        pickFile(event.dataTransfer.files[0]);
      }
    }
  };

  const change = (field: UploadFieldType, value: string): void => setValues(current => ({ ...current, [field]: value }));

  const submit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();

    if (!file) {
      setError('Choose a PDF first');

      return;
    }

    const toSend = categoriesToSend(categories, categoryQuery, known ?? []);

    if (typeof toSend === 'string') {
      setError(toSend);

      return;
    }

    setCategories(toSend);
    setCategoryQuery('');
    setBusy(true);
    setError(null);

    try {
      onUploaded(
        await uploadDocument(file, {
          categories: toSend,
          title: values.title.trim(),
          languages: values.languages.trim()
        })
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  return {
    file,
    values,
    categories,
    categoryQuery,
    dragging,
    busy,
    locked,
    error,
    dropZone,
    pickFile,
    change,
    setCategories,
    setCategoryQuery,
    submit
  };
};
