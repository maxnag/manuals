import type { IProviderKeyUpdate, IProviderSettingsResponse } from '@manuals/shared';

import { request } from './request';

/**
 * Providers that take API keys, the stored key of each as a hint and whether a key is required
 *
 * @throws {RequestError} If the API fails
 *
 * @returns {Promise<IProviderSettingsResponse>}
 */
export const getProviderSettings = async (): Promise<IProviderSettingsResponse> => request<IProviderSettingsResponse>('settings/providers');

/**
 * Stores an API key with a chat model, or changes only the chat model when no key is given. The API checks the key
 * with the provider first
 *
 * @param {string} provider Provider code, e.g. "openai"
 * @param {IProviderKeyUpdate} update
 *
 * @throws {RequestError} If the provider refuses the key (422) or cannot be reached (503)
 *
 * @returns {Promise<IProviderSettingsResponse>} The settings after the change
 */
export const saveProviderKey = async (provider: string, update: IProviderKeyUpdate): Promise<IProviderSettingsResponse> =>
  request<IProviderSettingsResponse>(`settings/providers/${provider}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(update)
  });

/**
 * Deletes the stored key of a provider
 *
 * @param {string} provider
 *
 * @throws {RequestError} If the API fails
 *
 * @returns {Promise<void>}
 */
export const deleteProviderKey = async (provider: string): Promise<void> =>
  request<void>(`settings/providers/${provider}`, { method: 'DELETE' });
