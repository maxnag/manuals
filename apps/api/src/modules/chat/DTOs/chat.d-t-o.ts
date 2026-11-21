import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import {
  CHAT_CATEGORY_MAX_LENGTH,
  CHAT_QUESTION_MAX_LENGTH,
  DOCUMENT_CATEGORIES_MAX,
  DOCUMENT_CATEGORY_SEPARATOR,
  IChatRequest
} from '@manuals/shared';

import { CATEGORY_NAME_PATTERN } from '../../../constants';
import { toCategoryList } from '../../../helpers/category.helper';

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
   * Restricts the answer to the manuals that have every one of these categories
   *
   * @var {string[]}
   */
  @ApiPropertyOptional({
    type: [String],
    description: `Restricts the answer to the manuals that have every one of these categories (up to ${DOCUMENT_CATEGORIES_MAX}, compared case-insensitively), see GET /api/categories`,
    example: ['kitchen', 'oven']
  })
  @IsOptional()
  @Transform(toCategoryList)
  @IsArray()
  @ArrayMaxSize(DOCUMENT_CATEGORIES_MAX)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(CHAT_CATEGORY_MAX_LENGTH, { each: true })
  @Matches(CATEGORY_NAME_PATTERN, { each: true, message: `each value in $property must not contain "${DOCUMENT_CATEGORY_SEPARATOR}"` })
  readonly categories?: string[];
}
