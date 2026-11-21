import { type RenderHookResult, act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import type { IDocumentsState } from '../interfaces/documents-state.interface';
import { useCategories } from './use-categories';
import { useDocuments } from './use-documents';

jest.mock('../client/request');
jest.mock('../constants', () => ({ ...jest.requireActual<object>('../constants'), DOCUMENTS_POLL_INTERVAL_MS: 20 }));

/**
 * Document with overrides
 *
 * @param {Partial<IDocument>} overrides
 *
 * @returns {IDocument}
 */
const doc = (overrides: Partial<IDocument> = {}): IDocument => ({
  id: 'd1',
  source_file: 'oven.pdf',
  title: 'Fictio KO60',
  categories: ['oven'],
  appliance: null,
  languages: ['en'],
  status: DocumentStatusEnum.READY,
  error: null,
  page_count: 24,
  chunk_count: 57,
  created_at: '2026-11-10T10:00:00.000Z',
  updated_at: '2026-11-10T10:00:00.000Z',
  ...overrides
});

/**
 * Fake API behind the mocked request(): the list is what the test sets; reset before every test
 */
const api = { documents: [] as IDocument[] };

/**
 * Renders the hook with its own SWR cache, once the first list has come
 *
 * @returns {Promise<RenderHookResult<IDocumentsState, unknown>>}
 */
const renderDocuments = async (): Promise<RenderHookResult<IDocumentsState, unknown>> => {
  const hook = renderHook(() => useDocuments(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
    )
  });

  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));

  return hook;
};

describe('useDocuments (unit)', () => {
  beforeEach(() => {
    api.documents = [];
    jest.mocked(request).mockImplementation((path: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') {
        api.documents = api.documents.filter(document => `documents/${document.id}` !== path);

        return Promise.resolve(undefined);
      }

      return Promise.resolve(api.documents);
    });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('gives the list and nothing in progress', async () => {
    api.documents = [doc({ id: 'a', categories: ['oven'] }), doc({ id: 'b', categories: ['hob'] }), doc({ id: 'c', categories: ['oven'] })];
    const { result } = await renderDocuments();

    expect(result.current.documents).toHaveLength(3);
    expect(result.current.processing).toBeUndefined();
    expect(result.current.uploadFormKey).toBe(0);
  });

  it('names the manual that is still in progress', async () => {
    api.documents = [doc({ id: 'a' }), doc({ id: 'b', status: DocumentStatusEnum.PROCESSING })];
    const { result } = await renderDocuments();

    expect(result.current.processing?.id).toBe('b');
  });

  it('recreates the upload form at once for an upload that is already ready', async () => {
    const { result } = await renderDocuments();

    act(() => result.current.onUploaded(doc({ id: 'new' })));

    expect(result.current.uploadFormKey).toBe(1);
    await waitFor(() => expect(result.current.documents?.[0]?.id).toBe('new'));
  });

  it('follows a queued upload and recreates the form only once it is ready', async () => {
    const { result } = await renderDocuments();
    const queued = doc({ id: 'new', status: DocumentStatusEnum.PENDING });

    api.documents = [queued];
    act(() => result.current.onUploaded(queued));

    expect(result.current.uploadFormKey).toBe(0);
    await waitFor(() => expect(result.current.processing?.id).toBe('new'));

    api.documents = [{ ...queued, status: DocumentStatusEnum.READY }];

    await waitFor(() => expect(result.current.uploadFormKey).toBe(1));
    expect(result.current.processing).toBeUndefined();
  });

  it('keeps the form for a retry when processing fails', async () => {
    const { result } = await renderDocuments();
    const queued = doc({ id: 'new', status: DocumentStatusEnum.PENDING });

    api.documents = [queued];
    act(() => result.current.onUploaded(queued));
    api.documents = [{ ...queued, status: DocumentStatusEnum.FAILED, error: 'No text layer' }];

    await waitFor(() => expect(result.current.documents?.[0]?.status).toBe(DocumentStatusEnum.FAILED));
    expect(result.current.uploadFormKey).toBe(0);
  });

  it('gives a manual new categories: the list shows it as the API returns it, and the categories are read again', async () => {
    api.documents = [doc({ id: 'a', categories: ['oven'] }), doc({ id: 'b' })];
    const { result } = renderHook(() => ({ documents: useDocuments(), categories: useCategories() }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
      )
    });
    const categoryReads = (): number => jest.mocked(request).mock.calls.filter(([path]) => path === 'categories').length;

    await waitFor(() => expect(result.current.documents.isLoading).toBe(false));
    await waitFor(() => expect(categoryReads()).toBe(1));
    jest.mocked(request).mockResolvedValueOnce(doc({ id: 'a', categories: ['Kitchen', 'oven'] }));

    await act(async () => result.current.documents.updateCategories('a', ['kitchen', 'oven']));

    expect(request).toHaveBeenCalledWith(
      'documents/a',
      expect.objectContaining({ method: 'PATCH', body: '{"categories":["kitchen","oven"]}' })
    );
    expect(result.current.documents.documents?.map(document => document.categories)).toEqual([['Kitchen', 'oven'], ['oven']]);
    expect(categoryReads()).toBe(2);
  });

  it('keeps the list when new categories are refused, and passes the reason on', async () => {
    api.documents = [doc({ id: 'a', categories: ['oven'] })];
    const { result } = await renderDocuments();

    jest.mocked(request).mockRejectedValueOnce(new RequestError(409, 'The document is being processed'));

    await act(async () => expect(result.current.updateCategories('a', ['hob'])).rejects.toThrow('The document is being processed'));
    expect(result.current.documents?.[0]?.categories).toEqual(['oven']);
  });

  it('deletes a manual and takes it off the list', async () => {
    api.documents = [doc({ id: 'a' }), doc({ id: 'b' })];
    const { result } = await renderDocuments();

    await act(async () => result.current.remove('a'));

    expect(request).toHaveBeenCalledWith('documents/a', { method: 'DELETE' });
    expect(result.current.documents?.map(document => document.id)).toEqual(['b']);
  });

  it('keeps the list when the delete is refused, and passes the reason on', async () => {
    api.documents = [doc({ id: 'a' })];
    const { result } = await renderDocuments();

    jest.mocked(request).mockRejectedValueOnce(new RequestError(409, 'Still processing'));

    await act(async () => expect(result.current.remove('a')).rejects.toThrow('Still processing'));
    expect(result.current.documents?.map(document => document.id)).toEqual(['a']);
  });

  it('gives the reason the list could not be read, and reads it again on retry', async () => {
    jest.mocked(request).mockRejectedValueOnce(new RequestError(502, 'The API is unavailable'));
    api.documents = [doc()];
    const { result } = await renderDocuments();

    expect(result.current.error?.message).toBe('The API is unavailable');

    act(() => result.current.retry());

    await waitFor(() => expect(result.current.documents).toHaveLength(1));
    expect(result.current.error).toBeUndefined();
  });

  it('reads the categories again after an upload and after a delete: both change them and their numbers', async () => {
    api.documents = [doc({ id: 'a' })];
    const { result } = renderHook(() => ({ documents: useDocuments(), categories: useCategories() }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
      )
    });
    const categoryReads = (): number => jest.mocked(request).mock.calls.filter(([path]) => path === 'categories').length;

    await waitFor(() => expect(result.current.documents.isLoading).toBe(false));
    await waitFor(() => expect(categoryReads()).toBe(1));

    act(() => result.current.documents.onUploaded(doc({ id: 'new' })));

    await waitFor(() => expect(categoryReads()).toBe(2));

    await act(async () => result.current.documents.remove('a'));

    expect(categoryReads()).toBe(3);
  });
});
