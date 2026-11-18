import { createMock } from '@golevelup/ts-jest';
import { ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import {
  APIErrorCodeEnum,
  ChatAdapterEnum,
  ChatProviderEnum,
  LowestReasoningEffortEnum,
  MaxTokensParameterEnum,
  ProviderSourceEnum
} from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID, PROVIDER_KEY_PROBE_TEXT, SERVER_CHAT_ENDPOINTS, SERVER_EMBEDDING_PROVIDER } from '../../../constants';
import { ProviderKeyRejectedError } from '../errors/provider-key-rejected.error';
import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';
import { IChatProvider } from '../interfaces/chat-provider.interface';
import { IEmbeddingProvider } from '../interfaces/embedding-provider.interface';
import { IEncryptedProviderKey, IKeyProvider, IWorkspaceProviderKey } from '../interfaces/provider-key.interface';
import { ModelRepository } from '../repositories/model.repository';
import { ProviderKeyRepository } from '../repositories/provider-key.repository';
import { OpenAICompatibleEmbeddingProvider } from './open-a-i-compatible-embedding.provider';
import { ProviderKeyCipherService } from './provider-key-cipher.service';
import { WorkspaceProvidersService } from './workspace-providers.service';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const API_KEY = 'sk-proj-0123456789abcdefghij';
const ENCRYPTED: IEncryptedProviderKey = { ciphertext: Buffer.from('c'), iv: Buffer.alloc(12), tag: Buffer.alloc(16), keyVersion: 1 };
const EMBEDDING_MODEL = {
  model: 'text-embedding-3-small',
  dims: 1536,
  queryInstruction: null,
  scoreThreshold: 0.42,
  duplicateSimilarity: 0.9
};
const CHAT_MODEL = {
  model: 'gpt-6-luna',
  maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
  supportsReasoningEffort: true,
  supportsTemperature: false,
  lowestReasoningEffort: LowestReasoningEffortEnum.NONE
};

/**
 * Key of the workspace as the repository returns it
 */
const keyOf = (overrides: Partial<IWorkspaceProviderKey> = {}): IWorkspaceProviderKey => ({
  providerId: 2,
  provider: 'openai',
  encrypted: ENCRYPTED,
  chatModel: CHAT_MODEL,
  embeddingModel: EMBEDDING_MODEL,
  updatedAt: new Date('2026-11-11T10:00:00Z'),
  ...overrides
});

/**
 * Endpoint a built chat provider speaks to
 *
 * @param {IChatProvider | undefined} provider
 *
 * @returns {IChatEndpoint | undefined}
 */
const endpointOf = (provider: IChatProvider | undefined): IChatEndpoint | undefined =>
  (provider as unknown as { endpoint?: IChatEndpoint } | undefined)?.endpoint;

describe('WorkspaceProvidersService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: WorkspaceProvidersService;
  let cipher: ProviderKeyCipherService;
  let repository: ProviderKeyRepository;
  let modelRepository: ModelRepository;
  let config: Record<string, unknown>;
  const serverEmbedding = createMock<IEmbeddingProvider>({ provider: 'ollama', model: 'qwen3-embedding:8b', dims: 1024 });
  const serverChatEndpoints: IChatEndpoint[] = [
    {
      provider: ChatProviderEnum.OLLAMA,
      adapter: ChatAdapterEnum.OPENAI_COMPATIBLE,
      baseURL: 'http://localhost:11434/v1',
      apiKey: 'not-needed',
      model: 'qwen3.8:27b-mlx',
      maxTokensParameter: MaxTokensParameterEnum.MAX_TOKENS,
      supportsReasoningEffort: true,
      supportsTemperature: true,
      lowestReasoningEffort: LowestReasoningEffortEnum.NONE
    }
  ];
  const serverChat = [expect.objectContaining({ provider: ChatProviderEnum.OLLAMA, model: 'qwen3.8:27b-mlx' })];

  const build = async (): Promise<void> => {
    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => config[key]);

    moduleFixture = await Test.createTestingModule({
      providers: [
        WorkspaceProvidersService,
        { provide: ProviderKeyCipherService, useValue: createMock<ProviderKeyCipherService>() },
        { provide: ProviderKeyRepository, useValue: createMock<ProviderKeyRepository>() },
        { provide: ModelRepository, useValue: createMock<ModelRepository>() },
        { provide: SERVER_EMBEDDING_PROVIDER, useValue: serverEmbedding },
        { provide: SERVER_CHAT_ENDPOINTS, useValue: serverChatEndpoints },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    service = moduleFixture.get(WorkspaceProvidersService);
    cipher = moduleFixture.get(ProviderKeyCipherService);
    repository = moduleFixture.get(ProviderKeyRepository);
    modelRepository = moduleFixture.get(ModelRepository);
    jest.spyOn(modelRepository, 'findEmbeddingCalibration').mockResolvedValue({ scoreThreshold: 0.55, duplicateSimilarity: 0.86 });
    jest.spyOn(modelRepository, 'findChatCapabilities').mockResolvedValue(null);
    jest.spyOn(cipher, 'decrypt').mockReturnValue(API_KEY);
    jest.spyOn(cipher, 'isOutdated').mockReturnValue(false);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  };

  beforeEach(async () => {
    config = { PROVIDER_ENV_FALLBACK: false, EMBEDDING_BATCH_SIZE: 16 };
    await build();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('forWorkspace() with a stored key', () => {
    it('builds the providers of the key: catalog models, the threshold of its embedding model, the key bound to its row', async () => {
      jest.spyOn(repository, 'findActive').mockResolvedValue(keyOf());

      const providers = await service.forWorkspace(WORKSPACE_ID);

      expect(providers).toMatchObject({ source: ProviderSourceEnum.WORKSPACE, scoreThreshold: 0.42, duplicateSimilarity: 0.9 });
      expect(providers.embedding).toMatchObject({ provider: 'openai', model: 'text-embedding-3-small', dims: 1536 });
      expect(providers.chat.map(chat => `${chat.provider}/${chat.model}`)).toEqual(['openai/gpt-6-luna']);
      expect(jest.spyOn(cipher, 'decrypt')).toHaveBeenCalledWith(ENCRYPTED, { workspaceId: WORKSPACE_ID, providerId: 2 });
    });

    it('takes the search default when the embedding model has no duplicate similarity of its own', async () => {
      jest.spyOn(repository, 'findActive').mockResolvedValue(keyOf({ embeddingModel: { ...EMBEDDING_MODEL, duplicateSimilarity: null } }));

      await expect(service.forWorkspace(WORKSPACE_ID)).resolves.toMatchObject({ duplicateSimilarity: 0.86 });
    });

    it('reuses the built providers while the key is unchanged and rebuilds them once it changes', async () => {
      const findSpy = jest.spyOn(repository, 'findActive').mockResolvedValue(keyOf());
      const decryptSpy = jest.spyOn(cipher, 'decrypt');

      const first = await service.forWorkspace(WORKSPACE_ID);

      await expect(service.forWorkspace(WORKSPACE_ID)).resolves.toBe(first);
      expect(decryptSpy).toHaveBeenCalledTimes(1);

      findSpy.mockResolvedValue(keyOf({ updatedAt: new Date('2026-11-11T10:05:00Z') }));

      await expect(service.forWorkspace(WORKSPACE_ID)).resolves.not.toBe(first);
      expect(decryptSpy).toHaveBeenCalledTimes(2);
    });

    it('re-encrypts a key of an older master key with the current one', async () => {
      const reencrypted = { ...ENCRYPTED, keyVersion: 2 };

      jest.spyOn(repository, 'findActive').mockResolvedValue(keyOf());
      jest.spyOn(cipher, 'isOutdated').mockReturnValue(true);
      jest.spyOn(cipher, 'encrypt').mockReturnValue(reencrypted);
      const reencryptSpy = jest.spyOn(repository, 'reencrypt');

      await service.forWorkspace(WORKSPACE_ID);

      expect(reencryptSpy).toHaveBeenCalledWith({ workspaceId: WORKSPACE_ID, providerId: 2 }, reencrypted);
    });

    it('leaves a key of the current master key as it is', async () => {
      jest.spyOn(repository, 'findActive').mockResolvedValue(keyOf());
      const reencryptSpy = jest.spyOn(repository, 'reencrypt');

      await service.forWorkspace(WORKSPACE_ID);

      expect(reencryptSpy).not.toHaveBeenCalled();
    });

    it('fails when the stored key cannot be decrypted', async () => {
      jest.spyOn(repository, 'findActive').mockResolvedValue(keyOf());
      jest.spyOn(cipher, 'decrypt').mockImplementation(() => {
        throw new Error('Unsupported state or unable to authenticate data');
      });

      await expect(service.forWorkspace(WORKSPACE_ID)).rejects.toThrow('unable to authenticate');
    });
  });

  describe('forWorkspace() without a key', () => {
    beforeEach(() => {
      jest.spyOn(repository, 'findActive').mockResolvedValue(null);
    });

    it('refuses a user workspace with 409 provider_key_missing when the server fallback is off', async () => {
      const error = await service.forWorkspace(WORKSPACE_ID).catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({ code: APIErrorCodeEnum.PROVIDER_KEY_MISSING });
    });

    it('gives the workspace of the CLI tools the providers of the server even with the fallback off', async () => {
      await expect(service.forWorkspace(DEFAULT_WORKSPACE_ID)).resolves.toEqual({
        source: ProviderSourceEnum.SERVER,
        embedding: serverEmbedding,
        chat: serverChat,
        scoreThreshold: 0.55,
        duplicateSimilarity: 0.86
      });
    });

    it('lends the providers of the server to a user workspace when the fallback is on', async () => {
      config = { ...config, PROVIDER_ENV_FALLBACK: true };
      await build();
      jest.spyOn(repository, 'findActive').mockResolvedValue(null);

      await expect(service.forWorkspace(WORKSPACE_ID)).resolves.toMatchObject({ source: ProviderSourceEnum.SERVER, chat: serverChat });
    });

    it('applies the catalog to the server chat model: what the model accepts overrides the preset of its provider', async () => {
      const capabilities = {
        maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
        supportsReasoningEffort: true,
        supportsTemperature: false,
        lowestReasoningEffort: LowestReasoningEffortEnum.MINIMAL
      };
      const findSpy = jest.spyOn(modelRepository, 'findChatCapabilities').mockResolvedValue(capabilities);

      const { chat } = await service.forWorkspace(DEFAULT_WORKSPACE_ID);

      expect(findSpy).toHaveBeenCalledWith(ChatProviderEnum.OLLAMA, 'qwen3.8:27b-mlx');
      expect(endpointOf(chat[0])).toEqual({ ...serverChatEndpoints[0], ...capabilities });
    });

    it('keeps the preset of the provider for a model the catalog does not list, and warns', async () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

      const { chat } = await service.forWorkspace(DEFAULT_WORKSPACE_ID);

      expect(endpointOf(chat[0])).toEqual(serverChatEndpoints[0]);
      expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ provider: ChatProviderEnum.OLLAMA, model: 'qwen3.8:27b-mlx' }));
    });

    it('reads the catalog once per process and keeps the chain', async () => {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const findSpy = jest.spyOn(modelRepository, 'findChatCapabilities');

      const first = await service.forWorkspace(DEFAULT_WORKSPACE_ID);
      const second = await service.forWorkspace(DEFAULT_WORKSPACE_ID);

      expect(findSpy).toHaveBeenCalledTimes(1);
      expect(second.chat).toBe(first.chat);
    });

    it('forgets the providers of a deleted key', async () => {
      const findSpy = jest.spyOn(repository, 'findActive').mockResolvedValue(keyOf());

      await service.forWorkspace(WORKSPACE_ID);
      findSpy.mockResolvedValue(null);

      await expect(service.forWorkspace(WORKSPACE_ID)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('verifyKey()', () => {
    const provider: IKeyProvider = {
      id: 2,
      code: 'openai',
      name: 'OpenAI',
      embeddingModel: { ...EMBEDDING_MODEL, priceInput: 0.02, priceCachedInput: null, priceOutput: null },
      chatModels: []
    };

    it('embeds the probe word with the embedding model of the provider and the given key', async () => {
      const embedSpy = jest.spyOn(OpenAICompatibleEmbeddingProvider.prototype, 'embedQuery').mockResolvedValue([0]);

      await service.verifyKey(provider, API_KEY);

      expect(embedSpy).toHaveBeenCalledWith(PROVIDER_KEY_PROBE_TEXT);
      expect(embedSpy.mock.contexts[0]).toMatchObject({ provider: 'openai', model: 'text-embedding-3-small', dims: 1536 });
    });

    it('lets a rejection of the key through', async () => {
      const rejection = new ProviderKeyRejectedError(APIErrorCodeEnum.PROVIDER_KEY_INVALID, 'openai', 'text-embedding-3-small', 401);

      jest.spyOn(OpenAICompatibleEmbeddingProvider.prototype, 'embedQuery').mockRejectedValue(rejection);

      await expect(service.verifyKey(provider, API_KEY)).rejects.toBe(rejection);
    });
  });
});
