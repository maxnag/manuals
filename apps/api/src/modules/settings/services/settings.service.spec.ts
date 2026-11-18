import { createMock } from '@golevelup/ts-jest';
import {
  BadRequestException,
  ConflictException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { APIErrorCodeEnum, LowestReasoningEffortEnum, MaxTokensParameterEnum } from '@manuals/shared';

import { DocumentsService } from '../../documents/services/documents.service';
import { ProviderKeyRejectedError } from '../../providers/errors/provider-key-rejected.error';
import { IEmbeddingProvider } from '../../providers/interfaces/embedding-provider.interface';
import { IEncryptedProviderKey, IKeyProvider } from '../../providers/interfaces/provider-key.interface';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { ProviderKeyRepository } from '../../providers/repositories/provider-key.repository';
import { ProviderKeyCipherService } from '../../providers/services/provider-key-cipher.service';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { SettingsService } from './settings.service';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const API_KEY = 'sk-proj-0123456789abcdefghij';
const REQUEST_ID = '3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81';
const BINDING = { workspaceId: WORKSPACE_ID, providerId: 2 };
const ENCRYPTED: IEncryptedProviderKey = { ciphertext: Buffer.from('c'), iv: Buffer.alloc(12), tag: Buffer.alloc(16), keyVersion: 1 };
const chatModel = (id: number, model: string, isDefault: boolean) => ({
  id,
  model,
  label: model,
  isDefault,
  maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
  supportsReasoningEffort: true,
  supportsTemperature: false,
  lowestReasoningEffort: LowestReasoningEffortEnum.NONE,
  priceInput: 0.1,
  priceCachedInput: null,
  priceOutput: 0.5
});
const OPENAI: IKeyProvider = {
  id: 2,
  code: 'openai',
  name: 'OpenAI',
  embeddingModel: {
    model: 'text-embedding-3-small',
    dims: 1536,
    queryInstruction: null,
    scoreThreshold: 0.42,
    duplicateSimilarity: null,
    priceInput: 0.02,
    priceCachedInput: null,
    priceOutput: null
  },
  chatModels: [chatModel(3, 'gpt-6-luna', true), chatModel(4, 'gpt-6.1-terra', false)]
};

/**
 * Providers whose embedding model is the given one
 */
const providersWith = (provider: string, model: string, dims: number): IWorkspaceProviders =>
  createMock<IWorkspaceProviders>({ embedding: createMock<IEmbeddingProvider>({ provider, model, dims }) });

describe('SettingsService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: SettingsService;
  let workspaceProvidersService: WorkspaceProvidersService;
  let documentsService: DocumentsService;
  let providerKeyRepository: ProviderKeyRepository;

  beforeEach(async () => {
    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'PROVIDER_ENV_FALLBACK' ? false : undefined));

    moduleFixture = await Test.createTestingModule({
      providers: [
        SettingsService,
        { provide: WorkspaceProvidersService, useValue: createMock<WorkspaceProvidersService>() },
        { provide: ProviderKeyCipherService, useValue: createMock<ProviderKeyCipherService>({ encrypt: () => ENCRYPTED }) },
        { provide: DocumentsService, useValue: createMock<DocumentsService>() },
        { provide: ModelRepository, useValue: createMock<ModelRepository>({ findKeyProviders: () => Promise.resolve([OPENAI]) }) },
        { provide: ProviderKeyRepository, useValue: createMock<ProviderKeyRepository>() },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    service = moduleFixture.get(SettingsService);
    workspaceProvidersService = moduleFixture.get(WorkspaceProvidersService);
    documentsService = moduleFixture.get(DocumentsService);
    providerKeyRepository = moduleFixture.get(ProviderKeyRepository);
    jest.spyOn(providerKeyRepository, 'findStored').mockResolvedValue([]);
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('get()', () => {
    it('lists the catalog with prices and the stored key as a hint only, with the fallback flag', async () => {
      jest
        .spyOn(providerKeyRepository, 'findStored')
        .mockResolvedValue([{ providerId: 2, keyHint: 'sk-…ghij', chatModelId: 4, updatedAt: new Date('2026-11-11T10:00:00Z') }]);

      const settings = await service.get(WORKSPACE_ID);

      expect(settings.server_fallback).toBe(false);
      expect(settings.providers).toEqual([
        {
          code: 'openai',
          name: 'OpenAI',
          key: { hint: 'sk-…ghij', chat_model_id: 4, updated_at: '2026-11-11T10:00:00.000Z' },
          embedding_model: { model: 'text-embedding-3-small', dims: 1536, price_input: 0.02 },
          chat_models: [
            {
              id: 3,
              model: 'gpt-6-luna',
              label: 'gpt-6-luna',
              is_default: true,
              price_input: 0.1,
              price_cached_input: 0.1,
              price_output: 0.5
            },
            {
              id: 4,
              model: 'gpt-6.1-terra',
              label: 'gpt-6.1-terra',
              is_default: false,
              price_input: 0.1,
              price_cached_input: 0.1,
              price_output: 0.5
            }
          ]
        }
      ]);
    });

    it('shows no key when none is stored', async () => {
      await expect(service.get(WORKSPACE_ID)).resolves.toMatchObject({ providers: [{ code: 'openai', key: null }] });
    });
  });

  describe('save()', () => {
    it('refuses a provider that takes no keys with 404', async () => {
      await expect(service.save(WORKSPACE_ID, 'ollama', { api_key: API_KEY, chat_model_id: 3 })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses a chat model of another provider with 400 before calling anything', async () => {
      const verifySpy = jest.spyOn(workspaceProvidersService, 'verifyKey');

      await expect(service.save(WORKSPACE_ID, 'openai', { api_key: API_KEY, chat_model_id: 99 })).rejects.toBeInstanceOf(
        BadRequestException
      );
      expect(verifySpy).not.toHaveBeenCalled();
    });

    it('changes only the chat model of the stored key when no key is sent', async () => {
      const updateSpy = jest.spyOn(providerKeyRepository, 'updateChatModel').mockResolvedValue(true);
      const verifySpy = jest.spyOn(workspaceProvidersService, 'verifyKey');

      await service.save(WORKSPACE_ID, 'openai', { chat_model_id: 4 });

      expect(updateSpy).toHaveBeenCalledWith(BINDING, 4);
      expect(verifySpy).not.toHaveBeenCalled();
    });

    it('answers 404 to a model change when no key is stored', async () => {
      jest.spyOn(providerKeyRepository, 'updateChatModel').mockResolvedValue(false);

      await expect(service.save(WORKSPACE_ID, 'openai', { chat_model_id: 4 })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('checks a new key with the provider, stores it encrypted with its hint and reindexes under the request id when the embedding model changes', async () => {
      const verifySpy = jest.spyOn(workspaceProvidersService, 'verifyKey').mockResolvedValue();
      const saveSpy = jest.spyOn(providerKeyRepository, 'save');
      const reindexSpy = jest.spyOn(documentsService, 'reindex').mockResolvedValue(2);

      jest
        .spyOn(workspaceProvidersService, 'forWorkspace')
        .mockResolvedValueOnce(providersWith('ollama', 'qwen3-embedding:8b', 1024))
        .mockResolvedValueOnce(providersWith('openai', 'text-embedding-3-small', 1536));

      await service.save(WORKSPACE_ID, 'openai', { api_key: API_KEY, chat_model_id: 3 }, REQUEST_ID);

      expect(verifySpy).toHaveBeenCalledWith(OPENAI, API_KEY);
      expect(saveSpy).toHaveBeenCalledWith(BINDING, ENCRYPTED, 'sk-…ghij', 3);
      expect(reindexSpy).toHaveBeenCalledWith(WORKSPACE_ID, REQUEST_ID);
    });

    it('reindexes the first key of a workspace that had no providers', async () => {
      const reindexSpy = jest.spyOn(documentsService, 'reindex').mockResolvedValue(0);

      jest.spyOn(workspaceProvidersService, 'verifyKey').mockResolvedValue();
      jest
        .spyOn(workspaceProvidersService, 'forWorkspace')
        .mockRejectedValueOnce(new ConflictException())
        .mockResolvedValueOnce(providersWith('openai', 'text-embedding-3-small', 1536));

      await service.save(WORKSPACE_ID, 'openai', { api_key: API_KEY, chat_model_id: 3 }, REQUEST_ID);

      expect(reindexSpy).toHaveBeenCalledWith(WORKSPACE_ID, REQUEST_ID);
    });

    it('does not reindex when a new key keeps the embedding model', async () => {
      const reindexSpy = jest.spyOn(documentsService, 'reindex');

      jest.spyOn(workspaceProvidersService, 'verifyKey').mockResolvedValue();
      jest.spyOn(workspaceProvidersService, 'forWorkspace').mockResolvedValue(providersWith('openai', 'text-embedding-3-small', 1536));

      await service.save(WORKSPACE_ID, 'openai', { api_key: API_KEY, chat_model_id: 3 });

      expect(reindexSpy).not.toHaveBeenCalled();
    });

    it.each([APIErrorCodeEnum.PROVIDER_KEY_INVALID, APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED])(
      'answers a key the provider refuses (%s) with 422 and stores nothing',
      async code => {
        const saveSpy = jest.spyOn(providerKeyRepository, 'save');

        jest
          .spyOn(workspaceProvidersService, 'verifyKey')
          .mockRejectedValue(new ProviderKeyRejectedError(code, 'openai', 'text-embedding-3-small', 401));

        const error = await service.save(WORKSPACE_ID, 'openai', { api_key: API_KEY, chat_model_id: 3 }).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(UnprocessableEntityException);
        expect((error as UnprocessableEntityException).getResponse()).toMatchObject({ code });
        expect(saveSpy).not.toHaveBeenCalled();
      }
    );

    it('answers an unreachable provider with 503 provider_key_unverified and stores nothing', async () => {
      const saveSpy = jest.spyOn(providerKeyRepository, 'save');

      jest.spyOn(workspaceProvidersService, 'verifyKey').mockRejectedValue(new Error('Connection error.'));

      const error = await service.save(WORKSPACE_ID, 'openai', { api_key: API_KEY, chat_model_id: 3 }).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect((error as ServiceUnavailableException).getResponse()).toMatchObject({ code: APIErrorCodeEnum.PROVIDER_KEY_UNVERIFIED });
      expect(saveSpy).not.toHaveBeenCalled();
    });
  });

  describe('delete()', () => {
    it('refuses a provider that takes no keys with 404', async () => {
      await expect(service.delete(WORKSPACE_ID, 'ollama')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('deletes the key and reindexes under the request id when the workspace falls back to the server model', async () => {
      const deleteSpy = jest.spyOn(providerKeyRepository, 'delete').mockResolvedValue(true);
      const reindexSpy = jest.spyOn(documentsService, 'reindex').mockResolvedValue(1);

      jest
        .spyOn(workspaceProvidersService, 'forWorkspace')
        .mockResolvedValueOnce(providersWith('openai', 'text-embedding-3-small', 1536))
        .mockResolvedValueOnce(providersWith('ollama', 'qwen3-embedding:8b', 1024));

      await service.delete(WORKSPACE_ID, 'openai', REQUEST_ID);

      expect(deleteSpy).toHaveBeenCalledWith(BINDING);
      expect(reindexSpy).toHaveBeenCalledWith(WORKSPACE_ID, REQUEST_ID);
    });

    it('does not reindex when the workspace is left without providers', async () => {
      const reindexSpy = jest.spyOn(documentsService, 'reindex');

      jest.spyOn(providerKeyRepository, 'delete').mockResolvedValue(true);
      jest
        .spyOn(workspaceProvidersService, 'forWorkspace')
        .mockResolvedValueOnce(providersWith('openai', 'text-embedding-3-small', 1536))
        .mockRejectedValueOnce(new ConflictException());

      await service.delete(WORKSPACE_ID, 'openai');

      expect(reindexSpy).not.toHaveBeenCalled();
    });

    it('does nothing more when no key was stored', async () => {
      const reindexSpy = jest.spyOn(documentsService, 'reindex');

      jest.spyOn(providerKeyRepository, 'delete').mockResolvedValue(false);

      await expect(service.delete(WORKSPACE_ID, 'openai')).resolves.toBeUndefined();
      expect(reindexSpy).not.toHaveBeenCalled();
    });
  });
});
