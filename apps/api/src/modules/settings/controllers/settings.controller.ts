import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse
} from '@nestjs/swagger';

import { IProviderSettingsResponse } from '@manuals/shared';

import { RequestId } from '../../session/decorators/request-id.decorator';
import { WorkspaceId } from '../../session/decorators/workspace-id.decorator';
import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { ProviderKeyUpdateDTO } from '../DTOs/provider-key.d-t-o';
import { SettingsService } from '../services/settings.service';

/**
 * API keys the session's workspace pays for the embeddings and the chat with
 */
@ApiTags('settings')
@ApiBearerAuth()
@UseGuards(WorkspaceGuard)
@ApiUnauthorizedResponse({ description: 'Missing, invalid or expired session token (`code: invalid_session`)' })
@Controller('settings/providers')
export class SettingsController {
  /**
   * @param {SettingsService} settingsService
   */
  constructor(private readonly settingsService: SettingsService) {}

  /**
   * Providers that take API keys and the keys stored for them
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<IProviderSettingsResponse>}
   */
  @Get()
  @ApiOperation({
    summary: 'List providers and stored keys',
    description:
      'Providers whose API key a user can store, their embedding model and the chat models to pick from, with prices in USD per 1M tokens. ' +
      'A stored key is shown only as a hint (`sk-…a1b2`). `server_fallback: false` means a key is required to upload manuals and ask questions.'
  })
  @ApiOkResponse({ description: 'Providers, stored keys and whether the server lends its own providers' })
  gets(@WorkspaceId() workspaceId: string): Promise<IProviderSettingsResponse> {
    return this.settingsService.get(workspaceId);
  }

  /**
   * Stores a key and a chat model, or changes only the chat model
   *
   * @param {string} provider
   * @param {ProviderKeyUpdateDTO} body
   * @param {string} workspaceId
   * @param {string | undefined} requestId
   *
   * @returns {Promise<IProviderSettingsResponse>}
   */
  @Put(':provider')
  @ApiParam({ name: 'provider', example: 'openai' })
  @ApiOperation({
    summary: 'Store an API key',
    description:
      'Checks the key with one embedding of a short word (a fraction of a cent), then stores it encrypted; the key is never returned. ' +
      'Without `api_key` only the chat model of the stored key changes. A key that changes the embedding model of the workspace ' +
      'queues its manuals for indexing again.'
  })
  @ApiOkResponse({ description: 'Settings after the change' })
  @ApiBadRequestResponse({ description: 'Malformed key or a chat model of another provider' })
  @ApiNotFoundResponse({ description: 'The provider takes no keys, or only the model is sent and no key is stored' })
  @ApiUnprocessableEntityResponse({
    description:
      'The provider refused the key (`code: provider_key_invalid`) or its account has no money left (`code: provider_quota_exceeded`)'
  })
  @ApiServiceUnavailableResponse({
    description:
      'The provider could not be reached to check the key (`code: provider_key_unverified`), or this server cannot store keys (`code: provider_keys_unavailable`)'
  })
  update(
    @Param('provider') provider: string,
    @Body() body: ProviderKeyUpdateDTO,
    @WorkspaceId() workspaceId: string,
    @RequestId() requestId?: string
  ): Promise<IProviderSettingsResponse> {
    return this.settingsService.save(workspaceId, provider, body, requestId);
  }

  /**
   * Deletes the stored key of a provider
   *
   * @param {string} provider
   * @param {string} workspaceId
   * @param {string | undefined} requestId
   *
   * @returns {Promise<void>}
   */
  @Delete(':provider')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'provider', example: 'openai' })
  @ApiOperation({
    summary: 'Delete an API key',
    description: 'Uploads and questions need a key again unless the server lends its providers.'
  })
  @ApiNoContentResponse({ description: 'Deleted, or there was no key' })
  @ApiNotFoundResponse({ description: 'The provider takes no keys' })
  delete(@Param('provider') provider: string, @WorkspaceId() workspaceId: string, @RequestId() requestId?: string): Promise<void> {
    return this.settingsService.delete(workspaceId, provider, requestId);
  }
}
