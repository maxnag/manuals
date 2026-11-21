import { type KeyboardEvent, useState } from 'react';

import { DOCUMENT_CATEGORIES_MAX, DOCUMENT_CATEGORY_SEPARATOR, type ICategory } from '@manuals/shared';

import { categoryKey, findCategory, rankCategories } from '../client/category-rank';
import { CATEGORY_SUGGESTIONS_LIMIT } from '../constants';
import type { ICategoryChip, ICategoryPickerProps, ICategoryPickerState } from '../interfaces/category-picker.interface';
import { useCategories } from './use-categories';

/**
 * "3 categories", "1 category"
 *
 * @param {number} count
 *
 * @returns {string}
 */
const categoryCount = (count: number): string => `${count} ${count === 1 ? 'category' : 'categories'}`;

/**
 * Names in quotes, joined
 *
 * @param {readonly string[]} names
 *
 * @returns {string}
 */
const quoted = (names: readonly string[]): string => names.map(name => `"${name}"`).join(', ');

/**
 * State of a category field. The chips are the categories not chosen yet, ranked for the typed text; in "filter" they
 * come from GET /api/categories narrowed by the choice (facets), so every combination finds a manual, and a chosen
 * category whose manuals are all deleted is dropped with a notice. In "assign" they are every category of the
 * workspace — a new manual may combine tags no manual has yet — and a name no category has is offered as new, last,
 * so Enter after a few letters picks an existing category rather than creating one from the letters
 *
 * @param {ICategoryPickerProps} props
 *
 * @returns {ICategoryPickerState}
 */
export const useCategoryPicker = ({
  mode,
  selected,
  onSelectedChange,
  query,
  onQueryChange
}: ICategoryPickerProps): ICategoryPickerState => {
  const filter = mode === 'filter';
  const [gone, setGone] = useState<readonly string[]>([]);

  const dropGone = (loaded: readonly ICategory[]): void => {
    const missing = selected.filter(
      name => !loaded.some(category => category.selected && categoryKey(category.category) === categoryKey(name))
    );

    if (missing.length > 0) {
      setGone(missing);
      onSelectedChange(selected.filter(name => !missing.includes(name)));
    }
  };

  const { categories, error, isLoading } = useCategories(filter ? selected : [], filter ? dropGone : undefined);
  const chosen = new Set(selected.map(categoryKey));
  const pool = (categories ?? []).filter(category => !chosen.has(categoryKey(category.category)));
  const full = selected.length >= DOCUMENT_CATEGORIES_MAX;
  const typed = query.trim();
  const offersNew = !filter && !full && typed !== '' && !chosen.has(categoryKey(typed)) && !findCategory(categories ?? [], typed);
  const chips: ICategoryChip[] = [
    ...(full ? [] : rankCategories(pool, query, CATEGORY_SUGGESTIONS_LIMIT)).map(({ category, documents }) => ({
      name: category,
      documents
    })),
    ...(offersNew ? [{ name: typed, documents: null }] : [])
  ];
  const matching = filter && !isLoading ? categories?.find(category => category.selected)?.documents : undefined;
  const matchesNothing = matching === 0;

  const add = (names: readonly string[]): void => {
    const next = [...selected];

    for (const name of names) {
      if (next.length < DOCUMENT_CATEGORIES_MAX && !next.some(current => categoryKey(current) === categoryKey(name))) {
        next.push(name);
      }
    }

    setGone([]);

    if (next.length !== selected.length) {
      onSelectedChange(next);
    }
  };

  const resolve = (name: string): string | null => {
    const existing = findCategory(filter ? pool : (categories ?? []), name);

    return existing?.category ?? (filter ? null : name.trim());
  };

  const type = (value: string): void => {
    const parts = value.split(DOCUMENT_CATEGORY_SEPARATOR);
    const last = parts.pop() ?? '';

    if (parts.length === 0) {
      onQueryChange(value.trimStart());

      return;
    }

    const typedParts = parts.map(part => part.trim()).filter(Boolean);
    const resolved = typedParts.map(resolve);

    add(resolved.filter(name => name !== null));
    onQueryChange([...typedParts.filter((_, index) => resolved[index] === null), last.trim()].filter(Boolean).join(' '));
  };

  const pick = (name: string): void => {
    add([name]);
    onQueryChange('');
  };

  const remove = (name: string): void => {
    setGone([]);
    onSelectedChange(selected.filter(current => current !== name));
  };

  const keyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();

      if (chips[0]) {
        pick(chips[0].name);
      }
    } else if (event.key === 'Backspace' && query === '' && selected.length > 0) {
      remove(selected[selected.length - 1] ?? '');
    } else if (event.key === 'Escape' && query !== '') {
      event.preventDefault();
      onQueryChange('');
    }
  };

  let caption: string | null = null;
  let warning = true;

  if (error) {
    caption = error.message;
  } else if (gone.length > 0) {
    caption = `${quoted(gone)} ${gone.length === 1 ? 'has' : 'have'} no manuals anymore`;
  } else if (matchesNothing) {
    caption = 'No manual has all of these categories';
  } else {
    warning = false;

    if (full) {
      caption = `At most ${categoryCount(DOCUMENT_CATEGORIES_MAX)}`;
    } else if (typed && chips.length === 0) {
      caption = `No category matches "${typed}"`;
    } else if (pool.length > 0) {
      caption = `Type to search ${categoryCount(pool.length)}`;
    } else if (filter && matching !== undefined) {
      caption = `${matching} ${matching === 1 ? 'manual has' : 'manuals have'} all of these categories`;
    } else if (!filter) {
      caption = 'Type a category and press Enter';
    }
  }

  return { chips, caption, warning, full, pick, remove, type, keyDown };
};
