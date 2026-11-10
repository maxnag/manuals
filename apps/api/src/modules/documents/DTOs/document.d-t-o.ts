import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { IDocumentUpload } from '@manuals/shared';

import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_SOURCE_FILE_MAX_LENGTH } from '../../../constants';

/**
 * Form fields of POST /api/documents; the file itself comes in the "file" field
 */
export class DocumentUploadDTO implements IDocumentUpload {
  /**
   * Category of the manual
   *
   * @var {string}
   */
  @ApiProperty({ description: 'Free-form category; questions can be restricted to it', example: 'induction_hob' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(CHAT_CATEGORY_MAX_LENGTH)
  readonly category!: string;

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
  @ApiPropertyOptional({ description: 'Comma-separated ISO 639-1 languages to keep from a multilingual manual', example: 'ru,uk' })
  @IsOptional()
  @Matches(/^[a-z]{2}(,[a-z]{2})*$/, { message: 'languages must be comma-separated ISO 639-1 codes, e.g. "ru,uk"' })
  readonly languages?: string;
}
