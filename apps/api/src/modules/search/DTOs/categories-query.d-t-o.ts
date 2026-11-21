import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_CATEGORIES_MAX, DOCUMENT_CATEGORY_SEPARATOR } from '@manuals/shared';

import { CATEGORY_NAME_PATTERN } from '../../../constants';
import { toCategoryList } from '../../../helpers/category.helper';

/**
 * Query of GET /api/categories. A repeated parameter (`?selected=kitchen&selected=oven`), not a comma-separated one:
 * a category is free text and may contain a comma
 */
export class CategoriesQueryDTO {
  /**
   * Categories already chosen; one parameter arrives as a string, a repeated one as an array, and both are validated
   * as an array
   *
   * @var {string | string[]}
   */
  @ApiPropertyOptional({
    type: [String],
    description:
      'Categories already chosen, the parameter repeated for each: lists them, marked selected, and the other categories of the manuals that have all of them. ' +
      'Omitted lists every category of the workspace',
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
  readonly selected?: string | string[];
}
