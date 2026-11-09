import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBadRequestResponse, ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';

import { IChatResponse } from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID } from '../../../constants';
import { ChatRequestDTO } from '../DTOs/chat.d-t-o';
import { ChatService } from '../services/chat.service';

/**
 * Questions about the manuals
 */
@ApiTags('chat')
@Controller('chat')
export class ChatController {
  /**
   * @param {ChatService} chatService
   */
  constructor(private readonly chatService: ChatService) {}

  /**
   * Answers a question from the manuals of the default workspace
   *
   * @param {ChatRequestDTO} body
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
  @ApiBadRequestResponse({ description: 'Empty or too long question or category' })
  @ApiServiceUnavailableResponse({ description: 'Every chat provider is unavailable (`code: providers_unavailable`)' })
  create(@Body() body: ChatRequestDTO): Promise<IChatResponse> {
    return this.chatService.ask({ workspaceId: DEFAULT_WORKSPACE_ID, question: body.question, category: body.category });
  }
}
