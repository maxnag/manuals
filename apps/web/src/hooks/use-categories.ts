import useSWR, { useSWRConfig } from 'swr';

import type { ICategory } from '@manuals/shared';

import { listCategories } from '../client/chat-api';
import { CATEGORIES_CACHE_KEY } from '../constants';
import type { ICategoriesState } from '../interfaces/categories-state.interface';

/**
 * SWR key of a category list
 */
type CategoriesKeyType = readonly [typeof CATEGORIES_CACHE_KEY, ...string[]];

/**
 * Reads the categories of a key
 *
 * @param {CategoriesKeyType} key
 *
 * @returns {Promise<readonly ICategory[]>}
 */
const fetchCategories = async ([, ...selected]: CategoriesKeyType): Promise<readonly ICategory[]> => listCategories(selected);

/**
 * Categories of the manuals; with selected ones, as GET /api/categories narrows them. The previous list stays on screen
 * while the next one is read, so choosing a category does not blank the suggestions; isLoading tells it is not the
 * list of this selection yet. onLoaded gets every list read for the current selection, never one of an earlier
 * selection that arrives late; it is passed to SWR only when given, since an undefined onSuccess replaces the default
 *
 * @param {readonly string[]} selected
 * @param {(categories: readonly ICategory[]) => void} onLoaded
 *
 * @returns {ICategoriesState}
 */
export const useCategories = (
  selected: readonly string[] = [],
  onLoaded?: (categories: readonly ICategory[]) => void
): ICategoriesState => {
  const { data, error, isLoading } = useSWR<readonly ICategory[], Error, CategoriesKeyType>(
    [CATEGORIES_CACHE_KEY, ...selected],
    fetchCategories,
    onLoaded ? { keepPreviousData: true, onSuccess: onLoaded } : { keepPreviousData: true }
  );

  return { categories: data, error, isLoading };
};

/**
 * Re-reads every cached category list, narrowed or not: after an upload or a delete the numbers, and the categories
 * themselves, change
 *
 * @returns {() => Promise<void>}
 */
export const useRevalidateCategories = (): (() => Promise<void>) => {
  const { mutate } = useSWRConfig();

  return async (): Promise<void> => {
    await mutate(key => Array.isArray(key) && key[0] === CATEGORIES_CACHE_KEY);
  };
};
