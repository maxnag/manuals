import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Length, Matches, Min } from 'class-validator';

import { IProviderKeyUpdate, PROVIDER_API_KEY_MAX_LENGTH, PROVIDER_API_KEY_MIN_LENGTH } from '@manuals/shared';

/**
 * Body of PUT /api/settings/providers/:provider
 */
export class ProviderKeyUpdateDTO implements IProviderKeyUpdate {
  /**
   * New API key
   *
   * @var {string}
   */
  @ApiPropertyOptional({
    description:
      'New API key; checked with the provider before it is stored, then stored encrypted and never returned. Omit to change only the chat model',
    example: 'sk-proj-…'
  })
  @IsOptional()
  @IsString()
  @Length(PROVIDER_API_KEY_MIN_LENGTH, PROVIDER_API_KEY_MAX_LENGTH)
  @Matches(/^\S+$/, { message: 'api_key must not contain spaces' })
  readonly api_key?: string;

  /**
   * Chat model to answer with
   *
   * @var {number}
   */
  @ApiProperty({ description: 'Chat model to answer with: one of chat_models of the provider in GET /api/settings/providers', example: 2 })
  @IsInt()
  @Min(1)
  readonly chat_model_id!: number;
}
