import { type RenderHookResult, act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import type { IProviderSettings, IProviderSettingsResponse } from '@manuals/shared';

import { request } from '../client/request';
import type { IProviderSettingsState } from '../interfaces/provider-settings-state.interface';
import { useProviderSettings } from './use-provider-settings';

jest.mock('../client/request');

/**
 * OpenAI in the catalog, with or without a stored key
 */
const openai = (stored: boolean): IProviderSettings => ({
  code: 'openai',
  name: 'OpenAI',
  key: stored ? { hint: 'sk-…ghij', chat_model_id: 3, updated_at: '2026-11-11T10:00:00.000Z' } : null,
  embedding_model: { model: 'text-embedding-3-small', dims: 1536, price_input: 0.02 },
  chat_models: []
});

/**
 * Fake API behind the mocked request(): the settings are what the test sets
 */
const api = { settings: { providers: [openai(false)], server_fallback: false } as IProviderSettingsResponse };

/**
 * Renders the hook with its own SWR cache and waits for the first read
 *
 * @returns {Promise<RenderHookResult<IProviderSettingsState, unknown>>}
 */
const renderSettings = async (): Promise<RenderHookResult<IProviderSettingsState, unknown>> => {
  const hook = renderHook(() => useProviderSettings(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
    )
  });

  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));

  return hook;
};

describe('useProviderSettings (unit)', () => {
  beforeEach(() => {
    api.settings = { providers: [openai(false)], server_fallback: false };
    jest.mocked(request).mockImplementation((path: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        api.settings = { ...api.settings, providers: [openai(true)] };
      }

      if (init?.method === 'DELETE') {
        api.settings = { ...api.settings, providers: [openai(false)] };

        return Promise.resolve(undefined);
      }

      return Promise.resolve(path.startsWith('settings') ? api.settings : []);
    });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('requires a key when the server lends no providers and none is stored', async () => {
    const { result } = await renderSettings();

    expect(result.current.keyRequired).toBe(true);
  });

  it.each([
    ['a key is stored', { providers: [openai(true)], server_fallback: false }],
    ['the server lends its providers', { providers: [openai(false)], server_fallback: true }]
  ])('requires no key when %s', async (_case, settings) => {
    api.settings = settings;

    const { result } = await renderSettings();

    expect(result.current.keyRequired).toBe(false);
  });

  it('save() stores the key and takes the settings from the answer, without reading them again', async () => {
    const { result } = await renderSettings();

    await act(() => result.current.save('openai', { api_key: 'sk-proj-0123456789abcdefghij', chat_model_id: 3 }));

    expect(result.current.keyRequired).toBe(false);
    expect(result.current.settings?.providers[0]?.key?.hint).toBe('sk-…ghij');
    expect(jest.mocked(request).mock.calls.filter(([path, init]) => path === 'settings/providers' && !init)).toHaveLength(1);
  });

  it('remove() deletes the key and reads the settings again', async () => {
    api.settings = { providers: [openai(true)], server_fallback: false };

    const { result } = await renderSettings();

    await act(() => result.current.remove('openai'));

    expect(request).toHaveBeenCalledWith('settings/providers/openai', { method: 'DELETE' });
    await waitFor(() => expect(result.current.keyRequired).toBe(true));
  });

  it('lets a refusal of the key through to the form', async () => {
    const { result } = await renderSettings();

    jest.mocked(request).mockRejectedValueOnce(new Error('Your API key was rejected by the provider'));

    await expect(act(() => result.current.save('openai', { api_key: 'sk-proj-bad-0123456789abcd', chat_model_id: 3 }))).rejects.toThrow(
      'rejected by the provider'
    );
    expect(result.current.keyRequired).toBe(true);
  });
});
