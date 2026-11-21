'use client';

import { type ReactNode, useState } from 'react';

import { categoriesToSend } from '../client/category-rank';
import { useCategories } from '../hooks/use-categories';
import { CategoryPicker } from './category-picker';

/**
 * Props of the editor of the categories of one manual
 */
interface IDocumentCategoriesEditorProps {
  /**
   * The categories of the manual now, in their order
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * Stores the new categories; rejects with a message when the API refuses
   *
   * @var {(categories: string[]) => Promise<void>}
   */
  readonly onSave: (categories: string[]) => Promise<void>;

  /**
   * Called when editing ends without a change, or after a save
   *
   * @var {() => void}
   */
  readonly onClose: () => void;
}

/**
 * The categories of one manual in the field of the upload form, with Save and Cancel. Text left in the field counts
 * the same way as in an upload: only as a category the workspace has. Saving does not index the manual again
 *
 * @param {IDocumentCategoriesEditorProps} props
 *
 * @returns {ReactNode}
 */
export const DocumentCategoriesEditor = ({ categories, onSave, onClose }: IDocumentCategoriesEditorProps): ReactNode => {
  const [selected, setSelected] = useState<readonly string[]>(categories);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { categories: known } = useCategories();

  const save = async (): Promise<void> => {
    const toSend = categoriesToSend(selected, query, known ?? []);

    if (typeof toSend === 'string') {
      setError(toSend);

      return;
    }

    setSelected(toSend);
    setQuery('');
    setBusy(true);
    setError(null);

    try {
      await onSave(toSend);
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The categories could not be saved');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 pt-1">
      <CategoryPicker
        mode="assign"
        label="Categories of the manual"
        selected={selected}
        onSelectedChange={setSelected}
        query={query}
        onQueryChange={setQuery}
        disabled={busy}
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          disabled={busy}
          onClick={() => void save()}
          className="rounded bg-zinc-900 px-3 py-1 font-medium text-white disabled:opacity-40 touch:py-2 dark:bg-zinc-100 dark:text-zinc-900">
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="rounded px-3 py-1 hover:underline disabled:opacity-40 touch:py-2">
          Cancel
        </button>
        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </div>
  );
};
