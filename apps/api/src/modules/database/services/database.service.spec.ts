import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { ClientBase, PoolClient, PoolConfig, QueryResult } from 'pg';
import { registerTypes } from 'pgvector/pg';

import { DatabaseService } from './database.service';

jest.mock('pgvector/pg', () => ({ registerTypes: jest.fn() }));

const DATABASE_URL = 'postgres://rag:rag@localhost:5432/rag';

/**
 * Spy of the query of a pooled connection, typed, for pg overloads query()
 */
type ClientQuerySpyType = jest.SpyInstance<Promise<QueryResult>, [string, unknown[]?]>;

describe('DatabaseService (unit)', () => {
  let moduleFixture: TestingModule;
  let databaseService: DatabaseService;
  let poolOptions: PoolConfig;
  const registerTypesMock = jest.mocked(registerTypes);
  const runOnConnect = (client: ClientBase): Promise<void> => Promise.resolve(poolOptions.onConnect?.(client));

  beforeEach(async () => {
    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'DATABASE_URL' ? DATABASE_URL : undefined));

    moduleFixture = await Test.createTestingModule({
      providers: [DatabaseService, { provide: ConfigService, useValue: configService }]
    }).compile();

    databaseService = moduleFixture.get<DatabaseService>(DatabaseService);
    poolOptions = (databaseService.pool as unknown as { options: PoolConfig }).options;
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    registerTypesMock.mockReset();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(databaseService).toBeDefined();
  });

  it('configures the pool from DATABASE_URL with a bounded size and connection timeout', () => {
    expect(poolOptions).toMatchObject({ connectionString: DATABASE_URL, max: 10, connectionTimeoutMillis: 3_000 });
  });

  describe('query()', () => {
    it('delegates the text and parameters to the pool', async () => {
      const querySpy = jest.spyOn(databaseService.pool, 'query').mockResolvedValue({ rows: [{ id: 1 }] } as never);

      const result = await databaseService.query<{ id: number }>('SELECT $1::int AS id', [1]);

      expect(querySpy).toHaveBeenCalledWith('SELECT $1::int AS id', [1]);
      expect(result.rows).toEqual([{ id: 1 }]);
    });

    it('propagates database errors', async () => {
      jest.spyOn(databaseService.pool, 'query').mockRejectedValue(new Error('relation "chunks" does not exist') as never);

      await expect(databaseService.query('SELECT * FROM chunks')).rejects.toThrow('relation "chunks" does not exist');
    });
  });

  describe('onConnect hook', () => {
    it('registers the pgvector types on every new connection', async () => {
      const client = createMock<ClientBase>();

      await runOnConnect(client);

      expect(registerTypesMock).toHaveBeenCalledWith(client);
    });

    it('tolerates a missing extension and warns only once', async () => {
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      registerTypesMock.mockRejectedValue(new Error('vector type not found in the database'));

      await expect(runOnConnect(createMock<ClientBase>())).resolves.toBeUndefined();
      await runOnConnect(createMock<ClientBase>());

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(expect.stringMatching(/pnpm db:migrate/));
    });
  });

  describe('transaction()', () => {
    let client: PoolClient;
    let statements: string[];

    beforeEach(() => {
      statements = [];
      client = createMock<PoolClient>();
      (jest.spyOn(client, 'query') as unknown as ClientQuerySpyType).mockImplementation(text => {
        statements.push(text);

        return Promise.resolve({ rows: [] } as unknown as QueryResult);
      });
      (jest.spyOn(databaseService.pool, 'connect') as unknown as jest.SpyInstance<Promise<PoolClient>, []>).mockResolvedValue(client);
    });

    it('runs the work between BEGIN and COMMIT on one connection, returns its result and releases the connection', async () => {
      const releaseSpy = jest.spyOn(client, 'release');

      const result = await databaseService.transaction(async connection => {
        await connection.query('UPDATE documents SET status = $1', ['ready']);

        return 'done';
      });

      expect(result).toBe('done');
      expect(statements).toEqual(['BEGIN', 'UPDATE documents SET status = $1', 'COMMIT']);
      expect(releaseSpy).toHaveBeenCalledTimes(1);
    });

    it('rolls back, rethrows the error of the work and still releases the connection', async () => {
      const releaseSpy = jest.spyOn(client, 'release');
      const failure = new Error('duplicate key');

      await expect(
        databaseService.transaction(() => {
          throw failure;
        })
      ).rejects.toBe(failure);

      expect(statements).toEqual(['BEGIN', 'ROLLBACK']);
      expect(releaseSpy).toHaveBeenCalledTimes(1);
    });

    it('releases the connection when BEGIN itself fails', async () => {
      const releaseSpy = jest.spyOn(client, 'release');

      (jest.spyOn(client, 'query') as unknown as ClientQuerySpyType).mockImplementation(text =>
        text === 'BEGIN' ? Promise.reject(new Error('connection lost')) : Promise.resolve({ rows: [] } as unknown as QueryResult)
      );

      await expect(databaseService.transaction(() => Promise.resolve())).rejects.toThrow('connection lost');
      expect(releaseSpy).toHaveBeenCalledTimes(1);
    });
  });

  it('closes the pool on application shutdown', async () => {
    const pool = databaseService.pool as unknown as { end: () => Promise<void> };
    const endSpy = jest.spyOn(pool, 'end').mockResolvedValue();

    await databaseService.onApplicationShutdown();

    expect(endSpy).toHaveBeenCalledTimes(1);
  });

  it('logs an idle client error with its message and stack, not the error object', () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const error = new Error('terminating connection due to administrator command');

    databaseService.pool.emit('error', error, createMock<ClientBase>());

    expect(errorSpy).toHaveBeenCalledWith('Idle client error: terminating connection due to administrator command', error.stack);
  });
});
