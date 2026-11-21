import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';

import { DOCUMENT_CATEGORIES_MAX, ICategory } from '@manuals/shared';

import { categoryList } from '../../../helpers/category.helper';
import { WorkspaceId } from '../../session/decorators/workspace-id.decorator';
import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { CategoriesQueryDTO } from '../DTOs/categories-query.d-t-o';
import { SearchService } from '../services/search.service';

/**
 * Categories of the manuals
 */
@ApiTags('categories')
@ApiBearerAuth()
@UseGuards(WorkspaceGuard)
@Controller('categories')
export class CategoriesController {
  /**
   * @param {SearchService} searchService
   */
  constructor(private readonly searchService: SearchService) {}

  /**
   * Categories of the manuals of the session's workspace; with selected ones, the other categories of the manuals
   * that have all of them
   *
   * @param {CategoriesQueryDTO} query
   * @param {string} workspaceId
   *
   * @returns {Promise<ICategory[]>}
   */
  @Get()
  @ApiOperation({
    summary: 'List categories',
    description:
      'Categories of the manuals in any processing state, with the number of manuals and their languages. ' +
      'With `selected`, a facet over the manuals that have every selected category: the selected ones themselves, `selected: true`, ' +
      'counting those manuals (0 when none has them all), and the other categories of those manuals with their count. ' +
      'A selected category missing from the answer has no manuals anymore. Names are compared case-insensitively and come back as the workspace spells them'
  })
  @ApiOkResponse({ description: 'Categories, alphabetically; a category without manuals is never listed, a selected one neither' })
  @ApiBadRequestResponse({ description: `An empty or too long category, or more than ${DOCUMENT_CATEGORIES_MAX} selected` })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid or expired session token (`code: invalid_session`)' })
  gets(@Query() query: CategoriesQueryDTO, @WorkspaceId() workspaceId: string): Promise<ICategory[]> {
    return this.searchService.listCategories(workspaceId, categoryList(query.selected));
  }
}
