import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import type { QueryResult } from 'pg';

import { LowestReasoningEffortEnum, MaxTokensParameterEnum, ModelKindEnum } from '@manuals/shared';

import { DatabaseService } from '../../database/services/database.service';
import { IEncryptedProviderKey, IProviderKeyBinding } from '../interfaces/provider-key.interface';
import { ProviderKeyRepository } from './provider-key.repository';

/**
 * Spy of a query: the text and the parameters of each call, typed, for pg overloads query()
 */
type QuerySpyType = jest.SpyInstance<Promise<QueryResult>, [string, unknown[]?]>;

/**
 * Query result with the given rows and count of changed rows
 */
const result = (rows: unknown[], rowCount: number | null = rows.length): QueryResult => ({ rows, rowCount }) as unknown as QueryResult;

const BINDING: IProviderKeyBinding = { workspaceId: 'workspace-1', providerId: 2 };
const ENCRYPTED: IEncryptedProviderKey = { ciphertext: Buffer.from('c'), iv: Buffer.from('i'), tag: Buffer.from('t'), keyVersion: 1 };
const UPDATED_AT = new Date('2026-11-19T10:00:00.000Z');

const ACTIVE_ROW = {
  provider_id: 2,
  provider: 'openai',
  api_key_ciphertext: ENCRYPTED.ciphertext,
  api_key_iv: ENCRYPTED.iv,
  api_key_tag: ENCRYPTED.tag,
  key_version: 1,
  updated_at: UPDATED_AT,
  chat_model: 'gpt-5-nano',
  max_tokens_parameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
  supports_reasoning_effort: true,
  supports_temperature: false,
  lowest_reasoning_effort: LowestReasoningEffortEnum.MINIMAL,
  embedding_model: 'text-embedding-3-large',
  dims: 1536,
  query_instruction: null,
  score_threshold: 0.3,
  duplicate_similarity: 0.97
};

describe('ProviderKeyRepository (unit)', () => {
  let moduleFixture: TestingModule;
  let repository: ProviderKeyRepository;
  let databaseService: DatabaseService;
  let querySpy: QuerySpyType;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [ProviderKeyRepository, { provide: DatabaseService, useValue: createMock<DatabaseService>() }]
    }).compile();

    repository = moduleFixture.get(ProviderKeyRepository);
    databaseService = moduleFixture.get(DatabaseService);
    querySpy = (jest.spyOn(databaseService, 'query') as unknown as QuerySpyType).mockResolvedValue({
      rows: [],
      rowCount: 0
    } as unknown as QueryResult);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });

  describe('findActive', () => {
    it('maps the newest key of the workspace with its chat and embedding models', async () => {
      querySpy.mockResolvedValue(result([ACTIVE_ROW]));

      await expect(repository.findActive('workspace-1')).resolves.toEqual({
        providerId: 2,
        provider: 'openai',
        encrypted: ENCRYPTED,
        chatModel: {
          model: 'gpt-5-nano',
          maxTokensParameter: MaxTokensParameterEnum.MAX_COMPLETION_TOKENS,
          supportsReasoningEffort: true,
          supportsTemperature: false,
          lowestReasoningEffort: LowestReasoningEffortEnum.MINIMAL
        },
        embeddingModel: {
          model: 'text-embedding-3-large',
          dims: 1536,
          queryInstruction: null,
          scoreThreshold: 0.3,
          duplicateSimilarity: 0.97
        },
        updatedAt: UPDATED_AT
      });
      expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('k.workspace_id = $1'), [
        'workspace-1',
        ModelKindEnum.CHAT,
        ModelKindEnum.EMBEDDING
      ]);
    });

    it('is null for a workspace without a usable key', async () => {
      await expect(repository.findActive('workspace-1')).resolves.toBeNull();
    });
  });

  it('lists the stored keys of the workspace', async () => {
    const stored = [{ providerId: 2, keyHint: '…abcd', chatModelId: 5, updatedAt: UPDATED_AT }];

    querySpy.mockResolvedValue(result(stored));

    await expect(repository.findStored('workspace-1')).resolves.toBe(stored);
    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('WHERE workspace_id = $1'), ['workspace-1']);
  });

  it('saves a key of the workspace, replacing the one of the same provider', async () => {
    await repository.save(BINDING, ENCRYPTED, '…abcd', 5);

    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('ON CONFLICT (workspace_id, provider_id) DO UPDATE'), [
      'workspace-1',
      2,
      5,
      ENCRYPTED.ciphertext,
      ENCRYPTED.iv,
      ENCRYPTED.tag,
      1,
      '…abcd'
    ]);
  });

  it.each([
    [1, true],
    [0, false],
    [null, false]
  ])('changes the chat model of a stored key; %s rows changed → %s', async (rowCount, expected) => {
    querySpy.mockResolvedValue(result([], rowCount));

    await expect(repository.updateChatModel(BINDING, 7)).resolves.toBe(expected);
    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('WHERE workspace_id = $1 AND provider_id = $2'), ['workspace-1', 2, 7]);
  });

  it('re-encrypts a stored key of the workspace under a new master key', async () => {
    await repository.reencrypt(BINDING, { ...ENCRYPTED, keyVersion: 2 });

    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('key_version = $6'), [
      'workspace-1',
      2,
      ENCRYPTED.ciphertext,
      ENCRYPTED.iv,
      ENCRYPTED.tag,
      2
    ]);
  });

  it.each([
    [1, true],
    [0, false]
  ])('deletes a key of the workspace; %s rows deleted → %s', async (rowCount, expected) => {
    querySpy.mockResolvedValue(result([], rowCount));

    await expect(repository.delete(BINDING)).resolves.toBe(expected);
    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM workspace_provider_keys'), ['workspace-1', 2]);
  });
});
