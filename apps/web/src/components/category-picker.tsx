'use client';

import { type ReactNode, useId, useRef } from 'react';

import { CHAT_CATEGORY_MAX_LENGTH } from '@manuals/shared';

import { useCategoryPicker } from '../hooks/use-category-picker';
import type { ICategoryPickerProps } from '../interfaces/category-picker.interface';

/**
 * Category field: the chosen categories as tokens in the field (× removes one), the offered ones as chips under it.
 * The chips are ordinary buttons on the page, not a browser suggestion popup, so they show the same on every phone;
 * logic lives in useCategoryPicker
 *
 * @param {ICategoryPickerProps} props
 *
 * @returns {ReactNode}
 */
export const CategoryPicker = (props: ICategoryPickerProps): ReactNode => {
  const { mode, label, selected, query, disabled = false } = props;
  const { chips, caption, warning, full, pick, remove, type, keyDown } = useCategoryPicker(props);
  const inputRef = useRef<HTMLInputElement>(null);
  const captionId = useId();
  const placeholder = mode === 'filter' ? 'All manuals' : 'e.g. oven, kitchen';

  const choose = (name: string): void => {
    pick(name);
    inputRef.current?.focus();
  };

  const drop = (name: string): void => {
    remove(name);
    inputRef.current?.focus();
  };

  return (
    <div className="space-y-1.5 text-sm">
      <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded border border-zinc-300 bg-white px-2 py-1 focus-within:border-zinc-500 focus-within:ring-2 focus-within:ring-zinc-500/20 has-[:disabled]:opacity-50 dark:border-zinc-700 dark:bg-zinc-900">
        {selected.map(name => (
          <span key={name} className="inline-flex max-w-full items-center gap-1 rounded bg-zinc-200 py-0.5 pr-0.5 pl-2 dark:bg-zinc-700">
            <span className="min-w-0 wrap-anywhere">{name}</span>
            <button
              type="button"
              disabled={disabled}
              aria-label={`Remove "${name}"`}
              onClick={() => drop(name)}
              className="rounded px-1 text-zinc-500 hover:bg-zinc-300 hover:text-zinc-900 touch:px-2 dark:hover:bg-zinc-600 dark:hover:text-zinc-100">
              ×
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          aria-label={label}
          aria-describedby={caption ? captionId : undefined}
          disabled={disabled}
          readOnly={full}
          maxLength={CHAT_CATEGORY_MAX_LENGTH}
          value={query}
          onChange={event => type(event.target.value)}
          onKeyDown={keyDown}
          placeholder={selected.length === 0 ? placeholder : undefined}
          autoComplete="off"
          enterKeyHint="done"
          className="min-w-24 flex-1 bg-transparent py-0.5 outline-none"
        />
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chips.map(chip => (
            <button
              key={chip.documents === null ? `new:${chip.name}` : chip.name}
              type="button"
              disabled={disabled}
              onClick={() => choose(chip.name)}
              className={`max-w-full rounded-full border px-2.5 py-0.5 text-xs wrap-anywhere hover:bg-zinc-100 touch:py-1.5 dark:hover:bg-zinc-800 ${
                chip.documents === null ? 'border-dashed border-zinc-400 dark:border-zinc-600' : 'border-zinc-300 dark:border-zinc-700'
              }`}>
              {chip.documents === null ? (
                <>+ New &quot;{chip.name}&quot;</>
              ) : (
                <>
                  {chip.name} <span className="text-zinc-400">{chip.documents}</span>
                </>
              )}
            </button>
          ))}
        </div>
      )}
      {caption && (
        <p id={captionId} className={`text-xs ${warning ? 'text-amber-700 dark:text-amber-400' : 'text-zinc-500'}`}>
          {caption}
        </p>
      )}
    </div>
  );
};
