import { ConflictException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { APIErrorCodeEnum, ProviderSourceEnum } from '@manuals/shared';

import {
  DEFAULT_WORKSPACE_ID,
  PROVIDER_KEY_PROBE_TEXT,
  PROVIDER_WORKSPACE_CACHE_SIZE,
  SEARCH_DUPLICATE_SIMILARITY_DEFAULT,
  SERVER_CHAT_ENDPOINTS,
  SERVER_EMBEDDING_PROVIDER
} from '../../../constants';
import { EnvType } from '../../config/helpers/env.helper';
import { createChatProvider } from '../helpers/chat-provider.helper';
import { resolveWorkspaceChatEndpoint, resolveWorkspaceEmbeddingEndpoint } from '../helpers/workspace-endpoint.helper';
import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';
import { IChatProvider } from '../interfaces/chat-provider.interface';
import type { IEmbeddingProvider } from '../interfaces/embedding-provider.interface';
import { IKeyProvider, IWorkspaceProviderKey } from '../interfaces/provider-key.interface';
import { IWorkspaceProviders } from '../interfaces/workspace-providers.interface';
import { ModelRepository } from '../repositories/model.repository';
import { ProviderKeyRepository } from '../repositories/provider-key.repository';
import { OpenAICompatibleEmbeddingProvider } from './open-a-i-compatible-embedding.provider';
import { ProviderKeyCipherService } from './provider-key-cipher.service';

/**
 * Providers of a workspace built from its key, with the change time of the key they were built from
 */
interface ICachedProviders {
  /**
   * Change time of the key, in milliseconds
   *
   * @var {number}
   */
  readonly updatedAt: number;

  /**
   * Providers built from the key
   *
   * @var {IWorkspaceProviders}
   */
  readonly providers: IWorkspaceProviders;
}

/**
 * Decides whose providers a workspace uses: its own stored API key, otherwise the providers of the server environment —
 * for the workspace of the CLI tools always, for user workspaces only when PROVIDER_ENV_FALLBACK is on
 */
@Injectable()
export class WorkspaceProvidersService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(WorkspaceProvidersService.name);

  /**
   * Providers built from the keys of recently active workspaces, oldest first
   *
   * @var {Map<string, ICachedProviders>}
   */
  private readonly cache = new Map<string, ICachedProviders>();

  /**
   * Chat chain of the server environment with the catalog applied; built on first use, null before it
   *
   * @var {IChatProvider[] | null}
   */
  private serverChatProviders: readonly IChatProvider[] | null = null;

  /**
   * @param {ProviderKeyCipherService} providerKeyCipherService
   * @param {ProviderKeyRepository} providerKeyRepository
   * @param {ModelRepository} modelRepository
   * @param {IEmbeddingProvider} serverEmbeddingProvider
   * @param {IChatEndpoint[]} serverChatEndpoints
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly providerKeyCipherService: ProviderKeyCipherService,
    private readonly providerKeyRepository: ProviderKeyRepository,
    private readonly modelRepository: ModelRepository,
    @Inject(SERVER_EMBEDDING_PROVIDER) private readonly serverEmbeddingProvider: IEmbeddingProvider,
    @Inject(SERVER_CHAT_ENDPOINTS) private readonly serverChatEndpoints: readonly IChatEndpoint[],
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Providers of a workspace. The key is read from the database on every call, so a changed or removed key takes
   * effect on the next request of every API instance; decryption and SDK clients are reused while the key is unchanged
   *
   * @param {string} workspaceId
   *
   * @throws {ConflictException} If the workspace has no key and may not use the providers of the server
   * @throws {Error} If the stored key cannot be decrypted
   *
   * @returns {Promise<IWorkspaceProviders>}
   */
  async forWorkspace(workspaceId: string): Promise<IWorkspaceProviders> {
    const key = await this.providerKeyRepository.findActive(workspaceId);

    if (key === null) {
      this.cache.delete(workspaceId);

      return this.serverFor(workspaceId);
    }

    const cached = this.cache.get(workspaceId);

    if (cached?.updatedAt === key.updatedAt.getTime()) {
      return cached.providers;
    }

    const providers = await this.build(workspaceId, key);

    this.remember(workspaceId, { updatedAt: key.updatedAt.getTime(), providers });
    this.logger.debug({
      message: 'Workspace providers built',
      workspace_id: workspaceId,
      provider: key.provider,
      model: key.chatModel.model
    });

    return providers;
  }

  /**
   * Chat chain of the server environment. What each model accepts comes from the catalog, like for a key of a workspace;
   * the preset of the provider stays only for a model the catalog does not list. Read once per process: the catalog
   * changes by a migration, and a migration means a restart. Two first requests at once both read it — harmless
   *
   * @returns {Promise<IChatProvider[]>}
   */
  private async serverChat(): Promise<readonly IChatProvider[]> {
    this.serverChatProviders ??= await Promise.all(
      this.serverChatEndpoints.map(async endpoint => {
        const capabilities = await this.modelRepository.findChatCapabilities(endpoint.provider, endpoint.model);

        if (capabilities === null) {
          this.logger.warn({
            message: 'Chat model is not in the catalog, using the defaults of its provider',
            provider: endpoint.provider,
            model: endpoint.model
          });
        }

        return createChatProvider({ ...endpoint, ...capabilities });
      })
    );

    return this.serverChatProviders;
  }

  /**
   * Providers of the server for a workspace without a key. The calibration of the server embedding model is read
   * from the catalog on every call, like the key of a workspace: a threshold set there applies without a restart
   *
   * @param {string} workspaceId
   *
   * @throws {ConflictException} If the server fallback is off and the workspace is not the one of the CLI tools
   *
   * @returns {Promise<IWorkspaceProviders>}
   */
  private async serverFor(workspaceId: string): Promise<IWorkspaceProviders> {
    if (workspaceId !== DEFAULT_WORKSPACE_ID && !this.configService.get('PROVIDER_ENV_FALLBACK', { infer: true })) {
      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        code: APIErrorCodeEnum.PROVIDER_KEY_MISSING,
        message: 'Add your API key in the settings to upload manuals and ask questions'
      });
    }

    const { provider, model, dims } = this.serverEmbeddingProvider;
    const calibration = await this.modelRepository.findEmbeddingCalibration(provider, model, dims);

    return {
      source: ProviderSourceEnum.SERVER,
      embedding: this.serverEmbeddingProvider,
      chat: await this.serverChat(),
      scoreThreshold: calibration?.scoreThreshold ?? null,
      duplicateSimilarity: calibration?.duplicateSimilarity ?? SEARCH_DUPLICATE_SIMILARITY_DEFAULT
    };
  }

  /**
   * Checks a key before it is stored: one embedding of a short word with the default embedding model of the provider.
   * It catches a wrong key and an empty account alike and costs a fraction of a cent; listing the models would not
   * catch an empty account
   *
   * @param {IKeyProvider} provider
   * @param {string} apiKey
   *
   * @throws {ProviderKeyRejectedError} If the provider refuses the key or its account has no money left
   * @throws {Error} If the provider cannot be reached
   *
   * @returns {Promise<void>}
   */
  async verifyKey(provider: IKeyProvider, apiKey: string): Promise<void> {
    const batchSize = this.configService.get('EMBEDDING_BATCH_SIZE', { infer: true });
    const embedding = new OpenAICompatibleEmbeddingProvider(
      resolveWorkspaceEmbeddingEndpoint(provider.code, provider.embeddingModel, apiKey, batchSize)
    );

    await embedding.embedQuery(PROVIDER_KEY_PROBE_TEXT);
  }

  /**
   * Builds the providers of a stored key. A key encrypted with an older master key is re-encrypted with the current
   * one on the way: after a rotation every active workspace moves to the new master key by itself
   *
   * @param {string} workspaceId
   * @param {IWorkspaceProviderKey} key
   *
   * @throws {Error} If the key cannot be decrypted or the provider takes no user keys
   *
   * @returns {Promise<IWorkspaceProviders>}
   */
  private async build(workspaceId: string, key: IWorkspaceProviderKey): Promise<IWorkspaceProviders> {
    const binding = { workspaceId, providerId: key.providerId };
    const apiKey = this.providerKeyCipherService.decrypt(key.encrypted, binding);
    const batchSize = this.configService.get('EMBEDDING_BATCH_SIZE', { infer: true });

    if (this.providerKeyCipherService.isOutdated(key.encrypted)) {
      await this.providerKeyRepository.reencrypt(binding, this.providerKeyCipherService.encrypt(apiKey, binding));
      this.logger.log({
        message: 'API key re-encrypted with the current master key',
        workspace_id: workspaceId,
        from: key.encrypted.keyVersion
      });
    }

    return {
      source: ProviderSourceEnum.WORKSPACE,
      embedding: new OpenAICompatibleEmbeddingProvider(
        resolveWorkspaceEmbeddingEndpoint(key.provider, key.embeddingModel, apiKey, batchSize)
      ),
      chat: [createChatProvider(resolveWorkspaceChatEndpoint(key.provider, key.chatModel, apiKey))],
      scoreThreshold: key.embeddingModel.scoreThreshold,
      duplicateSimilarity: key.embeddingModel.duplicateSimilarity ?? SEARCH_DUPLICATE_SIMILARITY_DEFAULT
    };
  }

  /**
   * Caches the providers of a workspace, dropping the least recently stored workspace when full
   *
   * @param {string} workspaceId
   * @param {ICachedProviders} entry
   *
   * @returns {void}
   */
  private remember(workspaceId: string, entry: ICachedProviders): void {
    this.cache.delete(workspaceId);
    this.cache.set(workspaceId, entry);

    if (this.cache.size > PROVIDER_WORKSPACE_CACHE_SIZE) {
      const oldest = this.cache.keys().next();

      if (!oldest.done) {
        this.cache.delete(oldest.value);
      }
    }
  }
}
