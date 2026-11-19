import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import type { PoolClient, QueryResult } from 'pg';

import { DatabaseService } from '../../database/services/database.service';
import { PasswordResetRepository } from './password-reset.repository';

/**
 * Spy of a query: the text and the parameters of each call, typed, for pg overloads query()
 */
type QuerySpyType = jest.SpyInstance<Promise<QueryResult>, [string, unknown[]?]>;

/**
 * Query result with the given rows
 */
const result = (rows: unknown[]): QueryResult => ({ rows }) as unknown as QueryResult;

describe('PasswordResetRepository (unit)', () => {
  let moduleFixture: TestingModule;
  let repository: PasswordResetRepository;
  let databaseService: DatabaseService;
  let client: PoolClient;
  let clientQuerySpy: QuerySpyType;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [PasswordResetRepository, { provide: DatabaseService, useValue: createMock<DatabaseService>() }]
    }).compile();

    repository = moduleFixture.get(PasswordResetRepository);
    databaseService = moduleFixture.get(DatabaseService);
    client = createMock<PoolClient>();
    clientQuerySpy = jest.spyOn(client, 'query') as unknown as QuerySpyType;
    jest.spyOn(databaseService, 'transaction').mockImplementation(work => work(client));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });

  it('replaces the tokens of the user with a new one that expires after the given minutes', async () => {
    const querySpy = (jest.spyOn(databaseService, 'query') as unknown as QuerySpyType).mockResolvedValue({
      rows: []
    } as unknown as QueryResult);

    await repository.replace('user-1', 'token-hash', 60);

    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO password_reset_tokens'), ['user-1', 'token-hash', 60]);
  });

  describe('resetPassword', () => {
    it('in one transaction uses the token, sets the password, revokes every session and drops the other tokens', async () => {
      clientQuerySpy.mockResolvedValueOnce(result([{ user_id: 'user-1' }])).mockResolvedValue(result([]));

      await expect(repository.resetPassword('token-hash', 'password-hash')).resolves.toBe('user-1');

      const statements = clientQuerySpy.mock.calls.map(([text, params]) => [String(text).split(' ').slice(0, 3).join(' '), params]);

      expect(statements).toEqual([
        ['DELETE FROM password_reset_tokens', ['token-hash']],
        ['UPDATE users SET', ['user-1', 'password-hash']],
        ['DELETE FROM password_reset_tokens', ['user-1']]
      ]);
      expect(String(clientQuerySpy.mock.calls[1]?.[0])).toContain('session_version = session_version + 1');
    });

    it('changes nothing for an unknown, used or expired token', async () => {
      clientQuerySpy.mockResolvedValue(result([]));

      await expect(repository.resetPassword('token-hash', 'password-hash')).resolves.toBeNull();
      expect(clientQuerySpy).toHaveBeenCalledTimes(1);
    });

    it('lets a failure through, for the transaction to roll back', async () => {
      clientQuerySpy.mockResolvedValueOnce(result([{ user_id: 'user-1' }])).mockRejectedValueOnce(new Error('deadlock'));

      await expect(repository.resetPassword('token-hash', 'password-hash')).rejects.toThrow('deadlock');
    });
  });
});
