import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import type { QueryResult } from 'pg';

import { DatabaseService } from '../../database/services/database.service';
import { HealthRepository } from './health.repository';

describe('HealthRepository (unit)', () => {
  let moduleFixture: TestingModule;
  let repository: HealthRepository;
  let databaseService: DatabaseService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [HealthRepository, { provide: DatabaseService, useValue: createMock<DatabaseService>() }]
    }).compile();

    repository = moduleFixture.get(HealthRepository);
    databaseService = moduleFixture.get(DatabaseService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });

  it('reads the pgvector version and the number of applied migrations', async () => {
    jest
      .spyOn(databaseService, 'query')
      .mockResolvedValue({ rows: [{ pgvector_version: '0.8.1', migrations_applied: 10 }] } as QueryResult);

    await expect(repository.readDatabaseStatus()).resolves.toEqual({ pgvector_version: '0.8.1', migrations_applied: 10 });
  });

  it('reports nothing known when the query returns no row', async () => {
    jest.spyOn(databaseService, 'query').mockResolvedValue({ rows: [] } as unknown as QueryResult);

    await expect(repository.readDatabaseStatus()).resolves.toEqual({ pgvector_version: null, migrations_applied: null });
  });

  it('lets a database failure through, for the health check to report', async () => {
    jest.spyOn(databaseService, 'query').mockRejectedValue(new Error('connection refused'));

    await expect(repository.readDatabaseStatus()).rejects.toThrow('connection refused');
  });
});
