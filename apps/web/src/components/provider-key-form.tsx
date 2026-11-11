'use client';

import { type ReactNode, type SubmitEvent, useState } from 'react';

import { type IProviderKeyUpdate, type IProviderSettings, PROVIDER_API_KEY_MAX_LENGTH, PROVIDER_API_KEY_MIN_LENGTH } from '@manuals/shared';

import { formatUSD, indexingCost, questionsCost } from '../client/cost';
import { COST_PAGES_PER_QUOTE, COST_QUESTIONS_PER_QUOTE, SETTINGS_KEY_PAGES } from '../constants';

/**
 * Props of the key form of one provider
 */
interface IProviderKeyFormProps {
  /**
   * The provider, its models and the stored key
   *
   * @var {IProviderSettings}
   */
  readonly provider: IProviderSettings;

  /**
   * Stores a key with a chat model, or changes only the chat model
   *
   * @var {(provider: string, update: IProviderKeyUpdate) => Promise<void>}
   */
  readonly onSave: (provider: string, update: IProviderKeyUpdate) => Promise<void>;

  /**
   * Deletes the stored key
   *
   * @var {(provider: string) => Promise<void>}
   */
  readonly onDelete: (provider: string) => Promise<void>;
}

/**
 * API key and chat model of one provider. The stored key is shown only as its hint; an empty key field keeps it and
 * changes only the model. Every model shows a rough price in money, not in tokens
 *
 * @param {IProviderKeyFormProps} props
 *
 * @returns {ReactNode}
 */
export const ProviderKeyForm = ({ provider, onSave, onDelete }: IProviderKeyFormProps): ReactNode => {
  const { key, chat_models: chatModels } = provider;
  const defaultModel = chatModels.find(model => model.is_default) ?? chatModels[0];
  const [apiKey, setAPIKey] = useState('');
  const [chatModelId, setChatModelId] = useState(key?.chat_model_id ?? defaultModel?.id ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const keyPage = SETTINGS_KEY_PAGES[provider.code];

  const run = async (action: () => Promise<void>, done: string): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);

    try {
      await action();
      setAPIKey('');
      setNotice(done);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The settings could not be saved');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const trimmed = apiKey.trim();
    const update: IProviderKeyUpdate = trimmed ? { api_key: trimmed, chat_model_id: chatModelId } : { chat_model_id: chatModelId };

    void run(() => onSave(provider.code, update), trimmed ? 'Key checked and saved' : 'Chat model saved');
  };

  return (
    <section aria-label={provider.name} className="rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="font-semibold">{provider.name}</h2>
      <p className="mt-1 text-sm text-zinc-500">
        {key ? (
          <>
            Stored key <code className="text-zinc-700 dark:text-zinc-300">{key.hint}</code>, saved{' '}
            {new Date(key.updated_at).toLocaleDateString()}
          </>
        ) : (
          'No key stored'
        )}
      </p>

      <form onSubmit={submit}>
        <fieldset disabled={busy} className="mt-4 space-y-4">
          <label className="block text-sm">
            <span className="mb-1 block text-zinc-600 dark:text-zinc-400">API key{key ? '' : ' *'}</span>
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              required={!key}
              minLength={PROVIDER_API_KEY_MIN_LENGTH}
              maxLength={PROVIDER_API_KEY_MAX_LENGTH}
              value={apiKey}
              onChange={event => setAPIKey(event.target.value)}
              placeholder={key ? 'leave empty to keep the stored key' : 'sk-…'}
              className="w-full rounded border border-zinc-300 bg-transparent px-2 py-1.5 font-mono disabled:opacity-50 dark:border-zinc-700"
            />
            {keyPage && (
              <a
                href={keyPage}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-block text-xs text-sky-700 underline dark:text-sky-400">
                Get your {provider.name} API key
              </a>
            )}
          </label>

          <div role="radiogroup" aria-label="Chat model" className="space-y-1 text-sm">
            <span className="block text-zinc-600 dark:text-zinc-400">Chat model</span>
            {chatModels.map(model => (
              <label key={model.id} className="flex items-baseline gap-2">
                <input
                  type="radio"
                  name={`${provider.code}-chat-model`}
                  value={model.id}
                  checked={chatModelId === model.id}
                  onChange={() => setChatModelId(model.id)}
                />
                <span className="font-medium">{model.label}</span>
                <span className="text-zinc-500">
                  ≈ {formatUSD(questionsCost(model))} per {COST_QUESTIONS_PER_QUOTE.toLocaleString('en')} questions
                  {model.is_default && ' · default'}
                </span>
              </label>
            ))}
          </div>

          <p className="text-xs text-zinc-500">
            Manuals are indexed with {provider.embedding_model.model}: {formatUSD(indexingCost(provider.embedding_model))} per{' '}
            {COST_PAGES_PER_QUOTE} pages. Prices are rough estimates; {provider.name} bills you directly.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
              {busy ? 'Checking…' : 'Save'}
            </button>
            {key && (
              <button
                type="button"
                onClick={() => void run(() => onDelete(provider.code), 'Key deleted')}
                className="rounded border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800">
                Delete key
              </button>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
                {notice}
              </p>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
};
