import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

import { IChatRequest } from '@manuals/shared';

import { CHAT_CATEGORY_MAX_LENGTH, CHAT_QUESTION_MAX_LENGTH } from '../../../constants';

/**
 * Body of POST /api/chat
 */
export class ChatRequestDTO implements IChatRequest {
  /**
   * Question in any language
   *
   * @var {string}
   */
  @ApiProperty({
    description: 'Question in any language; the answer comes back in the same language',
    example: 'Духовка показывает E-5, что делать?'
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(CHAT_QUESTION_MAX_LENGTH)
  readonly question!: string;

  /**
   * Restricts the answer to one category
   *
   * @var {string}
   */
  @ApiPropertyOptional({ description: 'Restricts the answer to one category, see GET /api/categories', example: 'oven' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(CHAT_CATEGORY_MAX_LENGTH)
  readonly category?: string;
}
