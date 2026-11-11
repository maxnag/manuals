import { Body, Controller, Get, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';

import { IAuthResponse, IUser } from '@manuals/shared';

import { UserId } from '../../session/decorators/user-id.decorator';
import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { LoginDTO, RegisterDTO } from '../DTOs/auth.d-t-o';
import { AuthService } from '../services/auth.service';

/**
 * Accounts: the only routes that work without a token are registration and sign-in
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  /**
   * @param {AuthService} authService
   */
  constructor(private readonly authService: AuthService) {}

  /**
   * Creates an account and signs it in
   *
   * @param {RegisterDTO} body
   *
   * @returns {Promise<IAuthResponse>}
   */
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Register',
    description:
      'Creates an account with its own empty workspace and returns a token for it. Send the token as ' +
      '`Authorization: Bearer <token>`: documents and questions of the account are visible to no other account.'
  })
  @ApiCreatedResponse({ description: '`token`, `expires_at` and `user`' })
  @ApiBadRequestResponse({ description: 'Invalid email, password shorter than 8 characters, blank name' })
  @ApiConflictResponse({ description: 'The email already has an account (`code: email_taken`)' })
  register(@Body() body: RegisterDTO): Promise<IAuthResponse> {
    return this.authService.register(body);
  }

  /**
   * Signs in by email and password
   *
   * @param {LoginDTO} body
   *
   * @returns {Promise<IAuthResponse>}
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in', description: 'Returns a token for the workspace of the account.' })
  @ApiOkResponse({ description: '`token`, `expires_at` and `user`' })
  @ApiUnauthorizedResponse({ description: 'Unknown email or wrong password (`code: invalid_credentials`)' })
  @ApiTooManyRequestsResponse({ description: 'Too many failed attempts for this email (`code: too_many_attempts`)' })
  login(@Body() body: LoginDTO): Promise<IAuthResponse> {
    return this.authService.login(body);
  }

  /**
   * Renews a still valid token
   *
   * @param {string} userId
   *
   * @returns {Promise<IAuthResponse>}
   */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @UseGuards(WorkspaceGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Renew the token',
    description:
      'Exchanges a valid token for a new one with the full lifetime, so an active user is never signed out. An expired token cannot be renewed.'
  })
  @ApiOkResponse({ description: '`token`, `expires_at` and `user`' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid or expired token, or the account is gone (`code: invalid_session`)' })
  refresh(@UserId() userId: string): Promise<IAuthResponse> {
    return this.authService.refresh(userId);
  }

  /**
   * The signed-in user
   *
   * @param {string} userId
   *
   * @returns {Promise<IUser>}
   */
  @Get('me')
  @UseGuards(WorkspaceGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current user' })
  @ApiOkResponse({ description: '`id`, `email`, `first_name`, `last_name`, `workspace_id`' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid or expired token (`code: invalid_session`)' })
  me(@UserId() userId: string): Promise<IUser> {
    return this.authService.me(userId);
  }
}
