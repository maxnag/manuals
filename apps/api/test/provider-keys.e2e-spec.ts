import { createMock } from '@golevelup/ts-jest';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';

import { LowestReasoningEffortEnum, MaxTokensParameterEnum } from '@manuals/shared';

import { DatabaseService } from '../src/modules/database/services/database.service';
import { IProviderKeyBinding } from '../src/modules/providers/interfaces/provider-key.interface';
import { ModelRepository } from '../src/modules/providers/repositories/model.repository';
import { ProviderKeyRepository } from '../src/modules/providers/repositories/provider-key.repository';
import { ProviderKeyCipherService } from '../src/modules/providers/services/provider-key-cipher.service';

const DATABASE_URL_TEST = process.env.DATABASE_URL_TEST ?? 'postgres://rag:rag@localhost:5432/rag_test';
const API_KEY = 'sk-proj-0123456789abcdefghij';
const EMBEDDING_MODEL = 'text-embedding-3-large';

describe('Provider keys and catalog (e2e, rag_test)', () => {
  let moduleFixture: TestingModule;
  let databaseService: DatabaseService;
  let modelRepository: ModelRepository;
  let providerKeyRepository: ProviderKeyRepository;
  let cipher: ProviderKeyCipherService;
  let openaiId: number;
  let lunaId: number;
  let terraId: number;
  const workspaceA = randomUUID();
  const workspaceB = randomUUID();
  let bindingA: IProviderKeyBinding;

  const setThreshold = (threshold: number | null): Promise<unknown> =>
    databaseService.query('UPDATE models SET score_threshold = $1 WHERE model = $2', [threshold, EMBEDDING_MODEL]);

  const save = (binding: IProviderKeyBinding, chatModelId: number, apiKey = API_KEY): Promise<void> =>
    providerKeyRepository.save(binding, cipher.encrypt(apiKey, binding), 'sk-…ghij', chatModelId);

  beforeAll(async () => {
    if (!new URL(DATABASE_URL_TEST).pathname.endsWith('_test')) {
      throw new Error(`Refusing to run e2e tests against ${DATABASE_URL_TEST}: they change the catalog; use a *_test database`);
    }

    const configService = createMock<ConfigService>();
    const config: Record<string, unknown> = {
      DATABASE_URL: DATABASE_URL_TEST,
      PROVIDER_KEY_ENCRYPTION_KEYS: new Map([[1, randomBytes(32)]])
    };

    jest.spyOn(configService, 'get').mockImplementation((key: string) => config[key]);

    moduleFixture = await Test.createTestingModule({
      providers: [
        DatabaseService,
        ModelRepository,
        ProviderKeyRepository,
        ProviderKeyCipherService,
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    databaseService = moduleFixture.get(DatabaseService);
    modelRepository = moduleFixture.get(ModelRepository);
    providerKeyRepository = moduleFixture.get(ProviderKeyRepository);
    cipher = moduleFixture.get(ProviderKeyCipherService);

    const { rows } = await databaseService.query<{ provider_id: number; luna: number; terra: number }>(
      `SELECT p.id AS provider_id,
              (SELECT id FROM models WHERE provider_id = p.id AND model = 'gpt-6-luna') AS luna,
              (SELECT id FROM models WHERE provider_id = p.id AND model = 'gpt-6.1-terra') AS terra
       FROM providers p WHERE p.code = 'openai'`
    );

    openaiId = rows[0]?.provider_id as number;
    lunaId = rows[0]?.luna as number;
    terraId = rows[0]?.terra as number;
    bindingA = { workspaceId: workspaceA, providerId: openaiId };
    await databaseService.query('INSERT INTO workspaces (id) VALUES ($1), ($2)', [workspaceA, workspaceB]);
  });

  beforeEach(async () => {
    await databaseService.query('DELETE FROM workspace_provider_keys WHERE workspace_id = ANY($1::uuid[])', [[workspaceA, workspaceB]]);
    await setThreshold(0.42);
  });

  afterAll(async () => {
    await databaseService.query('DELETE FROM workspaces WHERE id = ANY($1::uuid[])', [[workspaceA, workspaceB]]);
    await databaseService.query(`DELETE FROM models WHERE model = 'e2e-gemini-chat'`);
    await setThreshold(null);
    await moduleFixture.close();
  });

  describe('ModelRepository.findKeyProviders()', () => {
    it('offers OpenAI with its embedding model and the selectable chat models, cheapest first, prices as numbers', async () => {
      const [openai, ...others] = await modelRepository.findKeyProviders();

      expect(others).toEqual([]);
      expect(openai).toMatchObject({
        code: 'openai',
        embeddingModel: { model: EMBEDDING_MODEL, dims: 1536, priceInput: 0.13 },
        chatModels: [
          { model: 'gpt-5-nano', isDefault: false, priceInput: 0.05, priceOutput: 0.4 },
          { model: 'gpt-6-luna', isDefault: true, priceInput: 0.1, priceCachedInput: 0.01, priceOutput: 0.5 },
          { model: 'gpt-6.1-terra', isDefault: false, priceInput: 1, priceOutput: 5 }
        ]
      });
      expect(openai?.embeddingModel.scoreThreshold).toBeCloseTo(0.42);
      expect(openai?.chatModels.every(model => model.maxTokensParameter === MaxTokensParameterEnum.MAX_COMPLETION_TOKENS)).toBe(true);
    });

    it('offers nothing while the embedding model is not calibrated: without a threshold the guardrail would not work', async () => {
      await setThreshold(null);

      await expect(modelRepository.findKeyProviders()).resolves.toEqual([]);
    });
  });

  describe('ModelRepository.findChatCapabilities()', () => {
    it('reads what a catalog chat model accepts: gpt-5-nano takes "minimal", not "none"', async () => {
      await expect(modelRepository.findChatCapabilities('openai', 'gpt-5-nano')).resolves.toEqual({
        maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
        supportsReasoningEffort: true,
        supportsTemperature: false,
        lowestReasoningEffort: LowestReasoningEffortEnum.MINIMAL
      });
      await expect(modelRepository.findChatCapabilities('openai', 'gpt-6-luna')).resolves.toMatchObject({
        lowestReasoningEffort: LowestReasoningEffortEnum.NONE
      });
    });

    it('is null for a model the catalog does not list, for another provider and for an embedding model of that name', async () => {
      await expect(modelRepository.findChatCapabilities('openai', 'gpt-4o')).resolves.toBeNull();
      await expect(modelRepository.findChatCapabilities('gemini', 'gpt-5-nano')).resolves.toBeNull();
      await expect(modelRepository.findChatCapabilities('openai', EMBEDDING_MODEL)).resolves.toBeNull();
    });
  });

  describe('ProviderKeyRepository', () => {
    it('stores a key encrypted and reads it back with its models; the stored bytes do not contain the key', async () => {
      await save(bindingA, lunaId);

      const key = await providerKeyRepository.findActive(workspaceA);
      const { rows } = await databaseService.query<{ api_key_ciphertext: Buffer }>(
        'SELECT api_key_ciphertext FROM workspace_provider_keys WHERE workspace_id = $1',
        [workspaceA]
      );

      expect(key).toMatchObject({
        providerId: openaiId,
        provider: 'openai',
        chatModel: { model: 'gpt-6-luna', supportsTemperature: false, supportsReasoningEffort: true },
        embeddingModel: { model: EMBEDDING_MODEL, dims: 1536, queryInstruction: null, duplicateSimilarity: null }
      });
      expect(cipher.decrypt((key as NonNullable<typeof key>).encrypted, bindingA)).toBe(API_KEY);
      expect(rows[0]?.api_key_ciphertext.toString('utf8')).not.toContain('sk-proj');
    });

    it('replaces the key of the same provider instead of adding a second one, and moves updated_at', async () => {
      await save(bindingA, lunaId);
      const before = await providerKeyRepository.findActive(workspaceA);

      await save(bindingA, terraId, 'sk-proj-replaced-key-0123456789');

      const stored = await providerKeyRepository.findStored(workspaceA);
      const after = await providerKeyRepository.findActive(workspaceA);

      expect(stored).toHaveLength(1);
      expect(stored[0]?.chatModelId).toBe(terraId);
      expect(cipher.decrypt((after as NonNullable<typeof after>).encrypted, bindingA)).toBe('sk-proj-replaced-key-0123456789');
      expect(after?.updatedAt.getTime()).toBeGreaterThanOrEqual(before?.updatedAt.getTime() ?? 0);
    });

    it('never shows the key of one workspace to another', async () => {
      await save(bindingA, lunaId);

      await expect(providerKeyRepository.findActive(workspaceB)).resolves.toBeNull();
      await expect(providerKeyRepository.findStored(workspaceB)).resolves.toEqual([]);
      await expect(providerKeyRepository.delete({ workspaceId: workspaceB, providerId: openaiId })).resolves.toBe(false);
      await expect(providerKeyRepository.findActive(workspaceA)).resolves.not.toBeNull();
    });

    it('does not use a key whose embedding model lost its threshold', async () => {
      await save(bindingA, lunaId);
      await setThreshold(null);

      await expect(providerKeyRepository.findActive(workspaceA)).resolves.toBeNull();
    });

    it('changes only the chat model of a stored key and reports when there is none', async () => {
      await expect(providerKeyRepository.updateChatModel(bindingA, terraId)).resolves.toBe(false);

      await save(bindingA, lunaId);

      await expect(providerKeyRepository.updateChatModel(bindingA, terraId)).resolves.toBe(true);
      await expect(providerKeyRepository.findActive(workspaceA)).resolves.toMatchObject({ chatModel: { model: 'gpt-6.1-terra' } });
    });

    it('re-encrypts a key without moving updated_at', async () => {
      await save(bindingA, lunaId);
      const before = await providerKeyRepository.findActive(workspaceA);

      await providerKeyRepository.reencrypt(bindingA, cipher.encrypt(API_KEY, bindingA));

      const after = await providerKeyRepository.findActive(workspaceA);

      expect(after?.updatedAt.getTime()).toBe(before?.updatedAt.getTime());
      expect(after?.encrypted.iv.equals(before?.encrypted.iv ?? Buffer.alloc(0))).toBe(false);
    });

    it('deletes a key and reports when there was none', async () => {
      await save(bindingA, lunaId);

      await expect(providerKeyRepository.delete(bindingA)).resolves.toBe(true);
      await expect(providerKeyRepository.delete(bindingA)).resolves.toBe(false);
      await expect(providerKeyRepository.findActive(workspaceA)).resolves.toBeNull();
    });

    it('the database refuses a chat model of another provider, whatever the code does', async () => {
      const { rows } = await databaseService.query<{ id: number }>(
        `INSERT INTO models (provider_id, kind, model, max_tokens_parameter, supports_reasoning_effort, supports_temperature, lowest_reasoning_effort)
         SELECT id, 'chat', 'e2e-gemini-chat', 'max_tokens', false, true, 'none' FROM providers WHERE code = 'gemini'
         RETURNING id`
      );

      await expect(save(bindingA, rows[0]?.id as number)).rejects.toThrow(/workspace_provider_keys_chat_model_fkey/);
    });
  });
});
