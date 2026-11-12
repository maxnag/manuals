import {
  BadRequestException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { APIErrorCodeEnum, IProviderKeyUpdate, IProviderSettings, IProviderSettingsResponse } from '@manuals/shared';

import { EnvType } from '../../config/helpers/env.helper';
import { DocumentsService } from '../../documents/services/documents.service';
import { ProviderKeyRejectedError } from '../../providers/errors/provider-key-rejected.error';
import { IKeyProvider, IStoredKey } from '../../providers/interfaces/provider-key.interface';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { ProviderKeyRepository } from '../../providers/repositories/provider-key.repository';
import { ProviderKeyCipherService } from '../../providers/services/provider-key-cipher.service';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { keyHint } from '../helpers/key-hint.helper';

/**
 * API keys of a workspace: which providers take them, which key is stored and which chat model answers.
 * A key is checked with the provider before it is stored and is stored only encrypted
 */
@Injectable()
export class SettingsService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(SettingsService.name);

  /**
   * @param {WorkspaceProvidersService} workspaceProvidersService
   * @param {ProviderKeyCipherService} providerKeyCipherService
   * @param {DocumentsService} documentsService
   * @param {ModelRepository} modelRepository
   * @param {ProviderKeyRepository} providerKeyRepository
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly workspaceProvidersService: WorkspaceProvidersService,
    private readonly providerKeyCipherService: ProviderKeyCipherService,
    private readonly documentsService: DocumentsService,
    private readonly modelRepository: ModelRepository,
    private readonly providerKeyRepository: ProviderKeyRepository,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Providers that take keys, with the key the workspace stored for each
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<IProviderSettingsResponse>}
   */
  async get(workspaceId: string): Promise<IProviderSettingsResponse> {
    const [providers, stored] = await Promise.all([
      this.modelRepository.findKeyProviders(),
      this.providerKeyRepository.findStored(workspaceId)
    ]);

    return {
      providers: providers.map(provider =>
        this.toSettings(
          provider,
          stored.find(key => key.providerId === provider.id)
        )
      ),
      server_fallback: this.configService.get('PROVIDER_ENV_FALLBACK', { infer: true })
    };
  }

  /**
   * Stores a new key with a chat model, or changes only the chat model of the stored key. When the new key changes
   * the embedding model of the workspace, its manuals are indexed again
   *
   * @param {string} workspaceId
   * @param {string} code Provider code
   * @param {IProviderKeyUpdate} update
   * @param {string | undefined} requestId Id of the request; the indexing it starts logs it
   *
   * @throws {NotFoundException} If the provider takes no keys, or only the model is sent and no key is stored
   * @throws {BadRequestException} If the chat model is not one of the provider's
   * @throws {UnprocessableEntityException} If the provider refuses the key or its account has no money left
   * @throws {ServiceUnavailableException} If keys cannot be stored on this server or the provider cannot be reached
   *
   * @returns {Promise<IProviderSettingsResponse>}
   */
  async save(workspaceId: string, code: string, update: IProviderKeyUpdate, requestId?: string): Promise<IProviderSettingsResponse> {
    const provider = await this.findProvider(code);
    const binding = { workspaceId, providerId: provider.id };

    if (!provider.chatModels.some(model => model.id === update.chat_model_id)) {
      throw new BadRequestException(`chat_model_id must be one of the chat models of ${provider.name}`);
    }

    if (update.api_key === undefined) {
      if (!(await this.providerKeyRepository.updateChatModel(binding, update.chat_model_id))) {
        throw new NotFoundException(`No ${provider.name} key is stored: send api_key`);
      }

      this.logger.log({ message: 'Chat model changed', workspace_id: workspaceId, provider: code, chat_model_id: update.chat_model_id });

      return this.get(workspaceId);
    }

    const encrypted = this.providerKeyCipherService.encrypt(update.api_key, binding);
    const embeddingBefore = await this.embeddingOf(workspaceId);

    await this.verify(provider, update.api_key);
    await this.providerKeyRepository.save(binding, encrypted, keyHint(update.api_key), update.chat_model_id);
    this.logger.log({ message: 'API key saved', workspace_id: workspaceId, provider: code, chat_model_id: update.chat_model_id });
    await this.reindexIfChanged(workspaceId, embeddingBefore, requestId);

    return this.get(workspaceId);
  }

  /**
   * Deletes the key of a provider; deleting a key that is not stored is not an error
   *
   * @param {string} workspaceId
   * @param {string} code Provider code
   * @param {string | undefined} requestId Id of the request; the indexing it starts logs it
   *
   * @throws {NotFoundException} If the provider takes no keys
   *
   * @returns {Promise<void>}
   */
  async delete(workspaceId: string, code: string, requestId?: string): Promise<void> {
    const provider = await this.findProvider(code);
    const embeddingBefore = await this.embeddingOf(workspaceId);

    if (await this.providerKeyRepository.delete({ workspaceId, providerId: provider.id })) {
      this.logger.log({ message: 'API key deleted', workspace_id: workspaceId, provider: code });
      await this.reindexIfChanged(workspaceId, embeddingBefore, requestId);
    }
  }

  /**
   * A provider that takes keys
   *
   * @param {string} code
   *
   * @throws {NotFoundException} If the provider takes no keys or is not ready for them
   *
   * @returns {Promise<IKeyProvider>}
   */
  private async findProvider(code: string): Promise<IKeyProvider> {
    const provider = (await this.modelRepository.findKeyProviders()).find(candidate => candidate.code === code);

    if (provider === undefined) {
      throw new NotFoundException(`Provider "${code}" takes no API keys`);
    }

    return provider;
  }

  /**
   * Checks a key with the provider
   *
   * @param {IKeyProvider} provider
   * @param {string} apiKey
   *
   * @throws {UnprocessableEntityException} If the provider refuses the key or its account has no money left
   * @throws {ServiceUnavailableException} If the provider cannot be reached
   *
   * @returns {Promise<void>}
   */
  private async verify(provider: IKeyProvider, apiKey: string): Promise<void> {
    try {
      await this.workspaceProvidersService.verifyKey(provider, apiKey);
    } catch (error) {
      if (error instanceof ProviderKeyRejectedError) {
        throw new UnprocessableEntityException({
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          code: error.code,
          message: error.userMessage
        });
      }

      throw new ServiceUnavailableException(
        {
          statusCode: HttpStatus.SERVICE_UNAVAILABLE,
          code: APIErrorCodeEnum.PROVIDER_KEY_UNVERIFIED,
          message: `${provider.name} could not be reached to check the key, nothing was saved: try again later`
        },
        { cause: error }
      );
    }
  }

  /**
   * Embedding model the workspace indexes with now; null when it has none (no key and no server fallback)
   * or its stored key cannot be read
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<string | null>}
   */
  private async embeddingOf(workspaceId: string): Promise<string | null> {
    try {
      const { embedding } = await this.workspaceProvidersService.forWorkspace(workspaceId);

      return `${embedding.provider}/${embedding.model}@${embedding.dims}`;
    } catch {
      return null;
    }
  }

  /**
   * Indexes the manuals of the workspace again when its embedding model changed: vectors of one model are not
   * searched with another
   *
   * @param {string} workspaceId
   * @param {string | null} embeddingBefore
   * @param {string | undefined} requestId
   *
   * @returns {Promise<void>}
   */
  private async reindexIfChanged(workspaceId: string, embeddingBefore: string | null, requestId?: string): Promise<void> {
    const embeddingAfter = await this.embeddingOf(workspaceId);

    if (embeddingAfter !== null && embeddingAfter !== embeddingBefore) {
      this.logger.log({ message: 'Embedding model changed', workspace_id: workspaceId, from: embeddingBefore, to: embeddingAfter });
      await this.documentsService.reindex(workspaceId, requestId);
    }
  }

  /**
   * Settings of one provider for the API
   *
   * @param {IKeyProvider} provider
   * @param {IStoredKey | undefined} stored
   *
   * @returns {IProviderSettings}
   */
  private toSettings(provider: IKeyProvider, stored: IStoredKey | undefined): IProviderSettings {
    return {
      code: provider.code,
      name: provider.name,
      key:
        stored === undefined
          ? null
          : { hint: stored.keyHint, chat_model_id: stored.chatModelId, updated_at: stored.updatedAt.toISOString() },
      embedding_model: {
        model: provider.embeddingModel.model,
        dims: provider.embeddingModel.dims,
        price_input: provider.embeddingModel.priceInput
      },
      chat_models: provider.chatModels.map(model => ({
        id: model.id,
        model: model.model,
        label: model.label,
        is_default: model.isDefault,
        price_input: model.priceInput,
        price_cached_input: model.priceCachedInput ?? model.priceInput,
        price_output: model.priceOutput ?? 0
      }))
    };
  }
}
