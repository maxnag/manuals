import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ICategory } from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID } from '../../../constants';
import { SearchService } from '../services/search.service';

/**
 * Categories of the manuals
 */
@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  /**
   * @param {SearchService} searchService
   */
  constructor(private readonly searchService: SearchService) {}

  /**
   * Categories of the manuals of the default workspace
   *
   * @returns {Promise<ICategory[]>}
   */
  @Get()
  @ApiOperation({ summary: 'List categories', description: 'Categories of the ready manuals with their count and languages' })
  @ApiOkResponse({ description: 'Categories, alphabetically' })
  gets(): Promise<ICategory[]> {
    return this.searchService.listCategories(DEFAULT_WORKSPACE_ID);
  }
}
