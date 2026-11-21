import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';

import { DOCUMENT_CATEGORIES_MAX, IChatResponse } from '@manuals/shared';

import { categoryList } from '../../../helpers/category.helper';
import { WorkspaceId } from '../../session/decorators/workspace-id.decorator';
import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { ChatRequestDTO } from '../DTOs/chat.d-t-o';
import { ChatService } from '../services/chat.service';

/**
 * Questions about the manuals
 */
@ApiTags('chat')
@ApiBearerAuth()
@UseGuards(WorkspaceGuard)
@Controller('chat')
export class ChatController {
  /**
   * @param {ChatService} chatService
   */
  constructor(private readonly chatService: ChatService) {}

  /**
   * Answers a question from the manuals of the session's workspace
   *
   * @param {ChatRequestDTO} body
   * @param {string} workspaceId
   *
   * @returns {Promise<IChatResponse>}
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Ask a question',
    description:
      'Answers only from the manuals, in the language of the question, with [file, p. N] citations. ' +
      'Returns "not found" in that language when the manuals have no answer.'
  })
  @ApiOkResponse({ description: 'Answer, its sources and the fragments the model saw; `guardrail` tells why an answer was limited' })
  @ApiBadRequestResponse({ description: `Empty or too long question or category, or more than ${DOCUMENT_CATEGORIES_MAX} categories` })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid or expired session token (`code: invalid_session`)' })
  @ApiServiceUnavailableResponse({ description: 'Every chat provider is unavailable (`code: providers_unavailable`)' })
  create(@Body() body: ChatRequestDTO, @WorkspaceId() workspaceId: string): Promise<IChatResponse> {
    return this.chatService.ask({ workspaceId, question: body.question, categories: categoryList(body.categories) });
  }
}
