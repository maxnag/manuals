import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import type { QueryResult } from 'pg';

import { DatabaseService } from '../../database/services/database.service';
import { SessionRepository } from './session.repository';

/**
 * Spy of a query: the text and the parameters of each call, typed, for pg overloads query()
 */
type QuerySpyType = jest.SpyInstance<Promise<QueryResult>, [string, unknown[]?]>;

describe('SessionRepository (unit)', () => {
  let moduleFixture: TestingModule;
  let repository: SessionRepository;
  let databaseService: DatabaseService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [SessionRepository, { provide: DatabaseService, useValue: createMock<DatabaseService>() }]
    }).compile();

    repository = moduleFixture.get(SessionRepository);
    databaseService = moduleFixture.get(DatabaseService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });

  it('checks the workspace, the user and the session version together', async () => {
    const querySpy = (jest.spyOn(databaseService, 'query') as unknown as QuerySpyType).mockResolvedValue({ rows: [{}] } as QueryResult);

    await expect(repository.isActive('user-1', 'workspace-1', 3)).resolves.toBe(true);
    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('u.session_version = $3'), ['workspace-1', 'user-1', 3]);
  });

  it('is not active when no row matches: a deleted account, another workspace, a revoked session', async () => {
    jest.spyOn(databaseService, 'query').mockResolvedValue({ rows: [] } as unknown as QueryResult);

    await expect(repository.isActive('user-1', 'workspace-1', 3)).resolves.toBe(false);
  });

  it('lets a database failure through', async () => {
    jest.spyOn(databaseService, 'query').mockRejectedValue(new Error('connection refused'));

    await expect(repository.isActive('user-1', 'workspace-1', 0)).rejects.toThrow('connection refused');
  });
});
