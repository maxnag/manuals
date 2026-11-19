import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import type { PoolClient, QueryResult } from 'pg';

import { DatabaseService } from '../../database/services/database.service';
import { NewUserType } from '../interfaces/user.interface';
import { UserRepository } from './user.repository';

/**
 * Spy of a query: the text and the parameters of each call, typed, for pg overloads query()
 */
type QuerySpyType = jest.SpyInstance<Promise<QueryResult>, [string, unknown[]?]>;

/**
 * Query result with the given rows
 */
const result = (rows: unknown[]): QueryResult => ({ rows }) as unknown as QueryResult;

const NEW_USER: NewUserType = { email: 'jane@example.com', firstName: 'Jane', lastName: 'Doe', passwordHash: 'argon2-hash' };

const ROW = {
  id: 'user-1',
  email: 'jane@example.com',
  first_name: 'Jane',
  last_name: 'Doe',
  password_hash: 'argon2-hash',
  workspace_id: 'workspace-1',
  session_version: 2
};

const RECORD = {
  id: 'user-1',
  email: 'jane@example.com',
  firstName: 'Jane',
  lastName: 'Doe',
  passwordHash: 'argon2-hash',
  workspaceId: 'workspace-1',
  sessionVersion: 2
};

describe('UserRepository (unit)', () => {
  let moduleFixture: TestingModule;
  let repository: UserRepository;
  let databaseService: DatabaseService;
  let client: PoolClient;
  let clientQuerySpy: QuerySpyType;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [UserRepository, { provide: DatabaseService, useValue: createMock<DatabaseService>() }]
    }).compile();

    repository = moduleFixture.get(UserRepository);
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

  describe('create', () => {
    it('creates the user and its own workspace in one transaction, at session version 0', async () => {
      clientQuerySpy.mockResolvedValueOnce(result([{ id: 'user-1' }])).mockResolvedValueOnce(result([{ id: 'workspace-1' }]));

      await expect(repository.create(NEW_USER)).resolves.toEqual({
        ...NEW_USER,
        id: 'user-1',
        workspaceId: 'workspace-1',
        sessionVersion: 0
      });
      expect(clientQuerySpy.mock.calls[0]?.[1]).toEqual(['jane@example.com', 'Jane', 'Doe', 'argon2-hash']);
      expect(clientQuerySpy.mock.calls[1]).toEqual([expect.stringContaining('INSERT INTO workspaces'), ['user-1']]);
    });

    it('creates nothing for an email that is taken, and says so with null', async () => {
      clientQuerySpy.mockResolvedValueOnce(result([]));

      await expect(repository.create(NEW_USER)).resolves.toBeNull();
      expect(clientQuerySpy).toHaveBeenCalledTimes(1);
    });

    it('lets a failure of the workspace through, for the transaction to roll the user back', async () => {
      clientQuerySpy.mockResolvedValueOnce(result([{ id: 'user-1' }])).mockRejectedValueOnce(new Error('deadlock'));

      await expect(repository.create(NEW_USER)).rejects.toThrow('deadlock');
    });
  });

  describe.each([
    ['findByEmail', 'jane@example.com', 'u.email = $1'],
    ['findById', 'user-1', 'u.id = $1']
  ] as const)('%s', (method, argument, condition) => {
    it('maps the row of the user and its workspace to a record', async () => {
      const querySpy = (jest.spyOn(databaseService, 'query') as unknown as QuerySpyType).mockResolvedValue({
        rows: [ROW]
      } as unknown as QueryResult);

      await expect(repository[method](argument)).resolves.toEqual(RECORD);
      expect(querySpy).toHaveBeenCalledWith(expect.stringContaining(condition), [argument]);
    });

    it('is null for an unknown user', async () => {
      jest.spyOn(databaseService, 'query').mockResolvedValue({ rows: [] } as unknown as QueryResult);

      await expect(repository[method](argument)).resolves.toBeNull();
    });
  });
});
