import type { IProviderKeyUpdate, IProviderSettingsResponse } from '@manuals/shared';

/**
 * API keys of the workspace and what the settings page and the banners can do with them
 */
export interface IProviderSettingsState {
  /**
   * Providers and stored keys; undefined until the first response
   *
   * @var {IProviderSettingsResponse | undefined}
   */
  readonly settings: IProviderSettingsResponse | undefined;

  /**
   * Why the settings could not be read
   *
   * @var {Error | undefined}
   */
  readonly error: Error | undefined;

  /**
   * Whether the first read is still running
   *
   * @var {boolean}
   */
  readonly isLoading: boolean;

  /**
   * Whether uploads and questions need a key the workspace has not stored: the server lends no providers of its own
   *
   * @var {boolean}
   */
  readonly keyRequired: boolean;

  /**
   * Stores a key with a chat model, or changes only the chat model
   *
   * @var {(provider: string, update: IProviderKeyUpdate) => Promise<void>}
   */
  readonly save: (provider: string, update: IProviderKeyUpdate) => Promise<void>;

  /**
   * Deletes the stored key of a provider
   *
   * @var {(provider: string) => Promise<void>}
   */
  readonly remove: (provider: string) => Promise<void>;
}
