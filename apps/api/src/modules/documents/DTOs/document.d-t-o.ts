import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBooleanString,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength
} from 'class-validator';

import {
  CHAT_CATEGORY_MAX_LENGTH,
  DOCUMENT_CATEGORIES_MAX,
  DOCUMENT_CATEGORY_SEPARATOR,
  DOCUMENT_SOURCE_FILE_MAX_LENGTH
} from '@manuals/shared';

import { CATEGORY_NAME_PATTERN } from '../../../constants';
import { toCategoryList } from '../../../helpers/category.helper';

/**
 * Form fields of POST /api/documents; the file itself comes in the "file" field. The categories arrive as a repeated
 * field (`categories=oven`, `categories=kitchen`): one as a string, several as an array, both validated as an array
 */
export class DocumentUploadDTO {
  /**
   * Categories of the manual in the order they are shown in
   *
   * @var {string | string[]}
   */
  @ApiProperty({
    type: [String],
    description:
      `1 to ${DOCUMENT_CATEGORIES_MAX} categories, the field repeated for each; their order is only the order they are shown in, ` +
      'the kind of appliance is named automatically. ' +
      'Compared case-insensitively with the categories the workspace has, which keep their spelling',
    example: ['induction_hob', 'kitchen']
  })
  @Transform(toCategoryList)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DOCUMENT_CATEGORIES_MAX)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(CHAT_CATEGORY_MAX_LENGTH, { each: true })
  @Matches(CATEGORY_NAME_PATTERN, { each: true, message: `each value in $property must not contain "${DOCUMENT_CATEGORY_SEPARATOR}"` })
  readonly categories!: string | string[];

  /**
   * Title of the manual
   *
   * @var {string}
   */
  @ApiPropertyOptional({ description: 'Title; the PDF metadata or the file name when omitted', example: 'Electrolux EIV63440BW' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(DOCUMENT_SOURCE_FILE_MAX_LENGTH)
  readonly title?: string;

  /**
   * Languages to keep
   *
   * @var {string}
   */
  @ApiPropertyOptional({ description: 'Comma-separated ISO 639-1 languages to keep from a multilingual manual', example: 'en,uk' })
  @IsOptional()
  @Matches(/^[a-z]{2}(,[a-z]{2})*$/, { message: 'languages must be comma-separated ISO 639-1 codes, e.g. "en,uk"' })
  readonly languages?: string;
}

/**
 * Body of PATCH /api/documents/:id
 */
export class DocumentUpdateDTO {
  /**
   * The new categories of the manual, in the order they are shown in
   *
   * @var {string[]}
   */
  @ApiProperty({
    type: [String],
    description:
      `1 to ${DOCUMENT_CATEGORIES_MAX} categories replacing all of them; their order is only the order they are shown in. ` +
      'Compared case-insensitively with the categories the workspace has, which keep their spelling',
    example: ['oven', 'kitchen']
  })
  @Transform(toCategoryList)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DOCUMENT_CATEGORIES_MAX)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(CHAT_CATEGORY_MAX_LENGTH, { each: true })
  @Matches(CATEGORY_NAME_PATTERN, { each: true, message: `each value in $property must not contain "${DOCUMENT_CATEGORY_SEPARATOR}"` })
  readonly categories!: string[];
}

/**
 * Query of GET /api/documents/:id/file
 */
export class DocumentFileQueryDTO {
  /**
   * Whether the file is saved as a download
   *
   * @var {string}
   */
  @ApiPropertyOptional({ description: '"true" or "1" saves the file as a download; otherwise the browser shows it', example: 'true' })
  @IsOptional()
  @IsBooleanString()
  readonly download?: string;
}
