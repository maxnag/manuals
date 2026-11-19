import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import type { QueryResult } from 'pg';

import { LowestReasoningEffortEnum, MaxTokensParameterEnum, ModelKindEnum } from '@manuals/shared';

import { DatabaseService } from '../../database/services/database.service';
import { ModelRepository } from './model.repository';

/**
 * Spy of a query: the text and the parameters of each call, typed, for pg overloads query()
 */
type QuerySpyType = jest.SpyInstance<Promise<QueryResult>, [string, unknown[]?]>;

/**
 * Query result with the given rows
 */
const result = (rows: unknown[]): QueryResult => ({ rows }) as unknown as QueryResult;

const CHAT_ROW = {
  id: 5,
  provider_id: 2,
  model: 'gpt-5-nano',
  label: 'GPT-5 nano',
  is_default: true,
  max_tokens_parameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
  supports_reasoning_effort: true,
  supports_temperature: false,
  lowest_reasoning_effort: LowestReasoningEffortEnum.MINIMAL,
  price_input: '0.05',
  price_cached_input: '0.005',
  price_output: '0.40'
};

describe('ModelRepository (unit)', () => {
  let moduleFixture: TestingModule;
  let repository: ModelRepository;
  let databaseService: DatabaseService;
  let querySpy: QuerySpyType;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [ModelRepository, { provide: DatabaseService, useValue: createMock<DatabaseService>() }]
    }).compile();

    repository = moduleFixture.get(ModelRepository);
    databaseService = moduleFixture.get(DatabaseService);
    querySpy = (jest.spyOn(databaseService, 'query') as unknown as QuerySpyType).mockResolvedValue(result([]));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });

  describe('ensureEmbeddingModel', () => {
    it('registers the model of the provider and creates its partial HNSW index on the same expression the search uses', async () => {
      querySpy.mockResolvedValueOnce(result([{ id: 7 }])).mockResolvedValueOnce(result([]));

      await expect(repository.ensureEmbeddingModel('openai', 'text-embedding-3-large', 1536)).resolves.toBe(7);
      expect(querySpy.mock.calls[0]?.[1]).toEqual(['openai', ModelKindEnum.EMBEDDING, 'text-embedding-3-large', 1536]);

      const index = String(querySpy.mock.calls[1]?.[0]);

      expect(index).toContain('chunk_embeddings_model_7_hnsw_idx');
      expect(index).toContain('(embedding::vector(1536)) vector_cosine_ops');
      expect(index).toContain('WHERE model_id = 7');
    });

    it('refuses an unknown provider: nothing was inserted', async () => {
      await expect(repository.ensureEmbeddingModel('nope', 'm', 3)).rejects.toThrow('Cannot register embedding model nope/m (3 dims)');
      expect(querySpy).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['an id that is not a whole number', [{ id: 'x' }], 3],
      ['dimensions that are not a whole number', [{ id: 7 }], 1.5]
    ])('creates no index for %s: both go into the text of the statement', async (_case, rows, dims) => {
      querySpy.mockResolvedValueOnce(result(rows));

      await expect(repository.ensureEmbeddingModel('openai', 'm', dims)).rejects.toThrow('Cannot register embedding model');
      expect(querySpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('findEmbeddingModelId', () => {
    it('finds the id of a registered model', async () => {
      querySpy.mockResolvedValue(result([{ id: 7 }]));

      await expect(repository.findEmbeddingModelId('openai', 'text-embedding-3-large', 1536)).resolves.toBe(7);
      expect(querySpy).toHaveBeenCalledWith(expect.any(String), ['openai', ModelKindEnum.EMBEDDING, 'text-embedding-3-large', 1536]);
    });

    it('is null for a model that is not registered', async () => {
      await expect(repository.findEmbeddingModelId('openai', 'm', 3)).resolves.toBeNull();
    });
  });

  describe('findEmbeddingCalibration', () => {
    it('reads the threshold and the duplicate similarity of a model', async () => {
      querySpy.mockResolvedValue(result([{ score_threshold: 0.3, duplicate_similarity: null }]));

      await expect(repository.findEmbeddingCalibration('openai', 'm', 3)).resolves.toEqual({
        scoreThreshold: 0.3,
        duplicateSimilarity: null
      });
    });

    it('is null for a model not in the catalog', async () => {
      await expect(repository.findEmbeddingCalibration('openai', 'm', 3)).resolves.toBeNull();
    });
  });

  describe('findChatCapabilities', () => {
    it('reads what the chat model accepts', async () => {
      querySpy.mockResolvedValue(result([CHAT_ROW]));

      await expect(repository.findChatCapabilities('openai', 'gpt-5-nano')).resolves.toEqual({
        maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
        supportsReasoningEffort: true,
        supportsTemperature: false,
        lowestReasoningEffort: LowestReasoningEffortEnum.MINIMAL
      });
      expect(querySpy).toHaveBeenCalledWith(expect.any(String), ['openai', ModelKindEnum.CHAT, 'gpt-5-nano']);
    });

    it('is null for a model not in the catalog', async () => {
      await expect(repository.findChatCapabilities('openai', 'gpt-unknown')).resolves.toBeNull();
    });
  });

  describe('findKeyProviders', () => {
    const PROVIDER_ROW = {
      id: 2,
      code: 'openai',
      name: 'OpenAI',
      model: 'text-embedding-3-large',
      dims: 1536,
      query_instruction: null,
      score_threshold: 0.3,
      duplicate_similarity: 0.97,
      price_input: '0.13'
    };

    it('gives every provider its embedding model and its own chat models, prices as numbers', async () => {
      querySpy
        .mockResolvedValueOnce(result([PROVIDER_ROW, { ...PROVIDER_ROW, id: 3, code: 'other', name: 'Other', price_input: null }]))
        .mockResolvedValueOnce(result([CHAT_ROW, { ...CHAT_ROW, id: 6, provider_id: 3, price_cached_input: null }]));

      const [openai, other] = await repository.findKeyProviders();

      expect(querySpy.mock.calls[1]?.[1]).toEqual([ModelKindEnum.CHAT, [2, 3]]);
      expect(openai).toMatchObject({
        id: 2,
        code: 'openai',
        embeddingModel: { model: 'text-embedding-3-large', priceInput: 0.13, priceCachedInput: null, priceOutput: null },
        chatModels: [{ id: 5, label: 'GPT-5 nano', isDefault: true, priceInput: 0.05, priceCachedInput: 0.005, priceOutput: 0.4 }]
      });
      expect(other?.embeddingModel.priceInput).toBe(0);
      expect(other?.chatModels).toEqual([expect.objectContaining({ id: 6, priceCachedInput: null })]);
    });

    it('asks for no chat models when no provider takes keys', async () => {
      await expect(repository.findKeyProviders()).resolves.toEqual([]);
      expect(querySpy).toHaveBeenCalledTimes(1);
    });
  });
});
