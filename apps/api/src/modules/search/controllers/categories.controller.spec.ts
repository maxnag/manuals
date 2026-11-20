import { createMock } from '@golevelup/ts-jest';
import { Test, TestingModule } from '@nestjs/testing';

import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { SearchService } from '../services/search.service';
import { CategoriesController } from './categories.controller';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';

describe('CategoriesController (unit)', () => {
  let moduleFixture: TestingModule;
  let controller: CategoriesController;
  let searchService: SearchService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      controllers: [CategoriesController],
      providers: [{ provide: SearchService, useValue: createMock<SearchService>() }]
    })
      .overrideGuard(WorkspaceGuard)
      .useValue(createMock<WorkspaceGuard>())
      .compile();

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

  it.each([
    ['without selected categories', {}, []],
    ['with one selected category, a single parameter', { selected: 'oven' }, ['oven']],
    ['with several selected categories, a repeated parameter', { selected: ['kitchen', 'oven'] }, ['kitchen', 'oven']]
  ])("lists the categories of the session's workspace %s", async (_case, query, selected) => {
    const categories = [{ category: 'oven', documents: 1, languages: ['ru'], selected: false }];
    const listSpy = jest.spyOn(searchService, 'listCategories').mockResolvedValue(categories);

    await expect(controller.gets(query, WORKSPACE_ID)).resolves.toBe(categories);
    expect(listSpy).toHaveBeenCalledWith(WORKSPACE_ID, selected);
  });

  it('propagates a database failure', async () => {
    jest.spyOn(searchService, 'listCategories').mockRejectedValue(new Error('connection refused'));

    await expect(controller.gets({}, WORKSPACE_ID)).rejects.toThrow('connection refused');
  });
});
