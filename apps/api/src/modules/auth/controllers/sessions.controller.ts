import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { ISessionResponse } from '@manuals/shared';

import { SessionService } from '../services/session.service';

/**
 * Anonymous sessions
 */
@ApiTags('sessions')
@Controller('sessions')
export class SessionsController {
  /**
   * @param {SessionService} sessionService
   */
  constructor(private readonly sessionService: SessionService) {}

  /**
   * Creates an anonymous session with its own empty workspace
   *
   * @returns {Promise<ISessionResponse>}
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a session',
    description:
      'Creates an empty private workspace and returns a token for it. Send it as `Authorization: Bearer <token>`: ' +
      'documents and questions of the session are visible to no other session.'
  })
  @ApiCreatedResponse({ description: '`token`, `workspace_id` and `expires_at`' })
  create(): Promise<ISessionResponse> {
    return this.sessionService.create();
  }
}
