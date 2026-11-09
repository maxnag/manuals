import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';

import { DEFAULT_WORKSPACE_ID } from '../../../constants';
import { SearchService } from '../services/search.service';
import { CategoriesController } from './categories.controller';

describe('CategoriesController (unit)', () => {
  let moduleFixture: TestingModule;
  let controller: CategoriesController;
  let searchService: SearchService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      controllers: [CategoriesController],
      providers: [{ provide: SearchService, useValue: createMock<SearchService>() }]
    }).compile();

    controller = moduleFixture.get(CategoriesController);
    searchService = moduleFixture.get(SearchService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('lists the categories of the default workspace', async () => {
    const categories = [{ category: 'oven', documents: 1, languages: ['ru'] }];
    const listSpy = jest.spyOn(searchService, 'listCategories').mockResolvedValue(categories);

    await expect(controller.gets()).resolves.toBe(categories);
    expect(listSpy).toHaveBeenCalledWith(DEFAULT_WORKSPACE_ID);
  });

  it('propagates a database failure', async () => {
    jest.spyOn(searchService, 'listCategories').mockRejectedValue(new Error('connection refused'));

    await expect(controller.gets()).rejects.toThrow('connection refused');
  });
});
