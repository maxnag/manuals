'use client';

import type { ReactNode } from 'react';

import { ProviderKeyForm } from '../../components/provider-key-form';
import { useProviderSettings } from '../../hooks/use-provider-settings';

/**
 * Settings: the API key the workspace pays for the embeddings and the chat with, and the chat model it answers with
 *
 * @returns {ReactNode}
 */
const SettingsPage = (): ReactNode => {
  const { settings, error, isLoading, keyRequired, save, remove } = useProviderSettings();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Settings</h1>
        <p className="text-sm text-zinc-500">
          Your API key pays for indexing your manuals and for answering your questions. It is checked with the provider, stored encrypted
          and never shown again. The text of your manuals and your questions goes to the provider with your key.
        </p>
        {keyRequired && <p className="text-sm font-medium text-amber-700 dark:text-amber-400">Uploads and questions need a key.</p>}
      </div>

      {isLoading && <p className="text-sm text-zinc-500">Loading…</p>}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error.message}</p>}
      {settings?.providers.length === 0 && <p className="text-sm text-zinc-500">No provider takes API keys yet.</p>}
      {settings?.providers.map(provider => (
        <ProviderKeyForm key={provider.code} provider={provider} onSave={save} onDelete={remove} />
      ))}
    </div>
  );
};

export default SettingsPage;
