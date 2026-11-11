import useSWR, { useSWRConfig } from 'swr';

import type { IProviderKeyUpdate, IProviderSettingsResponse } from '@manuals/shared';

import { deleteProviderKey, getProviderSettings, saveProviderKey } from '../client/settings-api';
import { CATEGORIES_CACHE_KEY, DOCUMENTS_CACHE_KEY, SETTINGS_CACHE_KEY } from '../constants';
import type { IProviderSettingsState } from '../interfaces/provider-settings-state.interface';

/**
 * API keys of the workspace, read once and shared by the settings page and the "add your key" banners. A new or
 * deleted key may change the embedding model, which queues the manuals for indexing again, so the manuals and the
 * categories are read again too
 *
 * @returns {IProviderSettingsState}
 */
export const useProviderSettings = (): IProviderSettingsState => {
  const { mutate: revalidate } = useSWRConfig();
  const { data: settings, error, isLoading, mutate } = useSWR<IProviderSettingsResponse, Error>(SETTINGS_CACHE_KEY, getProviderSettings);
  const keyRequired = settings !== undefined && !settings.server_fallback && settings.providers.every(provider => provider.key === null);

  const refreshManuals = async (): Promise<void> => {
    await Promise.all([revalidate(DOCUMENTS_CACHE_KEY), revalidate(CATEGORIES_CACHE_KEY)]);
  };

  const save = async (provider: string, update: IProviderKeyUpdate): Promise<void> => {
    await mutate(await saveProviderKey(provider, update), { revalidate: false });
    await refreshManuals();
  };

  const remove = async (provider: string): Promise<void> => {
    await deleteProviderKey(provider);
    await mutate();
    await refreshManuals();
  };

  return { settings, error, isLoading, keyRequired, save, remove };
};
