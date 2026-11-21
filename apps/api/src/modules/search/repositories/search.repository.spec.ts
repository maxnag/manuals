import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';
import type { PoolClient, QueryResult } from 'pg';

import { DocumentStatusEnum } from '@manuals/shared';

import { DatabaseService } from '../../database/services/database.service';
import { IVectorSearchQuery } from '../interfaces/search.interface';
import { SearchRepository } from './search.repository';

/**
 * Spy of a query: the text and the parameters of each call, typed, for pg overloads query()
 */
type QuerySpyType = jest.SpyInstance<Promise<QueryResult>, [string, unknown[]?]>;

/**
 * Query result with the given rows and count of changed rows
 */
const result = (rows: unknown[], rowCount: number | null = rows.length): QueryResult => ({ rows, rowCount }) as unknown as QueryResult;

const QUERY: IVectorSearchQuery = { workspaceId: 'workspace-1', modelId: 3, dims: 3, vector: [0.1, 0.2, 0.3], categories: [], limit: 20 };

describe('SearchRepository (unit)', () => {
  let moduleFixture: TestingModule;
  let repository: SearchRepository;
  let databaseService: DatabaseService;
  let client: PoolClient;
  let clientQuerySpy: QuerySpyType;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [SearchRepository, { provide: DatabaseService, useValue: createMock<DatabaseService>() }]
    }).compile();

    repository = moduleFixture.get(SearchRepository);
    databaseService = moduleFixture.get(DatabaseService);
    client = createMock<PoolClient>();
    clientQuerySpy = (jest.spyOn(client, 'query') as unknown as QuerySpyType).mockResolvedValue({ rows: [] } as never);
    jest.spyOn(databaseService, 'transaction').mockImplementation(work => work(client));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(repository).toBeDefined();
  });

  it.each([
    ['every category', []],
    ['the other categories of the manuals that have the selected ones', ['kitchen', 'oven']]
  ])('reads %s of the workspace in any processing state', async (_case, selected) => {
    const categories = [{ category: 'oven', documents: 2, languages: ['en'], selected: false }];
    const querySpy = (jest.spyOn(databaseService, 'query') as unknown as QuerySpyType).mockResolvedValue({
      rows: categories
    } as unknown as QueryResult);

    await expect(repository.findCategories('workspace-1', selected)).resolves.toBe(categories);
    expect(querySpy).toHaveBeenCalledWith(expect.stringContaining('d.workspace_id = $1'), ['workspace-1', selected]);
    expect(String(querySpy.mock.calls[0]?.[0])).not.toContain('d.status');
  });

  it.each([
    ['all categories', []],
    ['the manuals that have all the categories', ['kitchen', 'oven']]
  ])('reads the languages of %s of the workspace', async (_case, categories) => {
    const querySpy = jest
      .spyOn(databaseService, 'query')
      .mockResolvedValue({ rows: [{ language: 'en', chunks: 9 }] } as unknown as QueryResult);

    await expect(repository.findLanguages('workspace-1', categories)).resolves.toEqual([{ language: 'en', chunks: 9 }]);
    expect(querySpy).toHaveBeenCalledWith(expect.any(String), ['workspace-1', DocumentStatusEnum.READY, categories]);
  });

  describe('findNearest', () => {
    it('sets the iterative scan and ef_search for the transaction only, then searches the workspace', async () => {
      await repository.findNearest({ ...QUERY, categories: ['oven'] });

      expect(clientQuerySpy.mock.calls[0]).toEqual([
        expect.stringContaining("set_config('hnsw.iterative_scan', $1, true)"),
        ['relaxed_order', '20']
      ]);
      expect(clientQuerySpy.mock.calls[1]?.[1]).toEqual(['[0.1,0.2,0.3]', 'workspace-1', DocumentStatusEnum.READY, ['oven'], 20]);
    });

    it('casts to the dimensions of the model, the expression of its partial HNSW index', async () => {
      await repository.findNearest(QUERY);

      const text = String(clientQuerySpy.mock.calls[1]?.[0]);

      expect(text).toContain('e.embedding::vector(3) <=> $1::vector(3)');
      expect(text).toContain('WHERE e.model_id = 3');
    });

    it('searches every category without one', async () => {
      await repository.findNearest(QUERY);

      expect(clientQuerySpy.mock.calls[1]?.[1]?.[3]).toEqual([]);
      expect(String(clientQuerySpy.mock.calls[1]?.[0])).toContain('cardinality($4::text[]) = 0');
    });

    it('returns the chunks with their score and without the distance', async () => {
      clientQuerySpy.mockResolvedValueOnce(result([])).mockResolvedValueOnce(result([{ id: '1', distance: 0.2, score: 0.8 }]));

      await expect(repository.findNearest(QUERY)).resolves.toEqual([{ id: '1', score: 0.8 }]);
    });

    it.each([
      ['a model id that is not a whole number', { modelId: 1.5 }],
      ['a model id below 1', { modelId: 0 }],
      ['dimensions that are not a whole number', { dims: Number.NaN }],
      ['dimensions below 1', { dims: 0 }]
    ])('refuses %s before any SQL: they go into the text of the query', async (_case, overrides) => {
      await expect(repository.findNearest({ ...QUERY, ...overrides })).rejects.toThrow('Invalid embedding model');
      expect(databaseService.transaction).not.toHaveBeenCalled();
    });
  });
});
