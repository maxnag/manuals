import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import type { ICategory } from '@manuals/shared';

import { request } from '../client/request';
import { useCategories, useRevalidateCategories } from './use-categories';

jest.mock('../client/request');

/**
 * Category with the number of its manuals
 *
 * @param {string} name
 * @param {boolean} selected
 *
 * @returns {ICategory}
 */
const category = (name: string, selected = false): ICategory => ({ category: name, documents: 1, languages: [], selected });

/**
 * Wrapper with its own SWR cache, so tests do not share data
 *
 * @param {{ children: ReactNode }} props
 *
 * @returns {ReactNode}
 */
const wrapper = ({ children }: { children: ReactNode }): ReactNode => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
);

/**
 * Times the API was asked for the path
 *
 * @param {string} path
 *
 * @returns {number}
 */
const reads = (path: string): number => jest.mocked(request).mock.calls.filter(([called]) => called === path).length;

describe('useCategories (unit)', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('reads every category without a selection', async () => {
    jest.mocked(request).mockResolvedValue([category('oven')]);

    const { result } = renderHook(() => useCategories(), { wrapper });

    await waitFor(() => expect(result.current.categories).toEqual([category('oven')]));
    expect(request).toHaveBeenCalledWith('categories');
    expect(result.current.error).toBeUndefined();
  });

  it('reads the categories narrowed by the selection, each selected one as a repeated parameter', async () => {
    jest.mocked(request).mockResolvedValue([category('Kitchen', true)]);

    const { result } = renderHook(() => useCategories(['Kitchen', 'oven']), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(request).toHaveBeenCalledWith('categories?selected=Kitchen&selected=oven');
  });

  it('keeps the previous list on screen while the list of a new selection is read', async () => {
    let finish = (_value: ICategory[]): void => undefined;

    jest
      .mocked(request)
      .mockResolvedValueOnce([category('oven'), category('hob')])
      .mockReturnValueOnce(new Promise(resolve => (finish = resolve)));

    const { result, rerender } = renderHook(({ selected }: { selected: string[] }) => useCategories(selected), {
      wrapper,
      initialProps: { selected: [] as string[] }
    });

    await waitFor(() => expect(result.current.categories).toHaveLength(2));
    rerender({ selected: ['oven'] });

    expect(result.current.categories).toHaveLength(2);
    expect(result.current.isLoading).toBe(true);

    act(() => finish([category('oven', true)]));

    await waitFor(() => expect(result.current.categories).toEqual([category('oven', true)]));
    expect(result.current.isLoading).toBe(false);
  });

  it('hands every list of the current selection to onLoaded, and never a list of an earlier selection that comes late', async () => {
    let finishEarlier = (_value: ICategory[]): void => undefined;
    const onLoaded = jest.fn();

    jest
      .mocked(request)
      .mockImplementation((path: string) =>
        path === 'categories?selected=a' ? new Promise(resolve => (finishEarlier = resolve)) : Promise.resolve([category('b', true)])
      );

    const { rerender } = renderHook(({ selected }: { selected: string[] }) => useCategories(selected, onLoaded), {
      wrapper,
      initialProps: { selected: ['a'] }
    });

    rerender({ selected: ['b'] });
    await waitFor(() => expect(onLoaded).toHaveBeenCalled());
    finishEarlier([category('a', true)]);
    await act(() => Promise.resolve());

    expect(onLoaded.mock.calls.map(([categories]: unknown[]) => categories)).toEqual([[category('b', true)]]);
  });

  it('works without onLoaded: an undefined callback must not replace the default of SWR', async () => {
    jest.mocked(request).mockResolvedValue([category('oven')]);

    const { result } = renderHook(() => useCategories([]), { wrapper });

    await waitFor(() => expect(result.current.categories).toEqual([category('oven')]));
    expect(result.current.error).toBeUndefined();
  });

  it('gives the reason the list could not be read', async () => {
    jest.mocked(request).mockRejectedValue(new Error('The API is unavailable'));

    const { result } = renderHook(() => useCategories(), { wrapper });

    await waitFor(() => expect(result.current.error?.message).toBe('The API is unavailable'));
  });

  describe('useRevalidateCategories', () => {
    it('reads every cached category list again, narrowed or not, and nothing else', async () => {
      jest.mocked(request).mockResolvedValue([]);

      const { result } = renderHook(
        () => ({ all: useCategories(), narrowed: useCategories(['oven']), revalidate: useRevalidateCategories() }),
        { wrapper }
      );

      await waitFor(() => expect(result.current.narrowed.isLoading).toBe(false));
      await waitFor(() => expect(result.current.all.isLoading).toBe(false));

      const before = jest.mocked(request).mock.calls.length;

      await act(async () => result.current.revalidate());

      expect(reads('categories')).toBe(2);
      expect(reads('categories?selected=oven')).toBe(2);
      expect(jest.mocked(request).mock.calls).toHaveLength(before + 2);
    });
  });
});
