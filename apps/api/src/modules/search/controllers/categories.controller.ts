import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';

import { ICategory } from '@manuals/shared';

import { WorkspaceId } from '../../session/decorators/workspace-id.decorator';
import { WorkspaceGuard } from '../../session/guards/workspace.guard';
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
   * Categories of the manuals of the session's workspace
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<ICategory[]>}
   */
  @Get()
  @ApiOperation({ summary: 'List categories', description: 'Categories of the ready manuals with their count and languages' })
  @ApiOkResponse({ description: 'Categories, alphabetically' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid or expired session token (`code: invalid_session`)' })
  gets(@WorkspaceId() workspaceId: string): Promise<ICategory[]> {
    return this.searchService.listCategories(workspaceId);
  }
}
