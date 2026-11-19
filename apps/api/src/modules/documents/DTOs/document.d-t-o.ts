import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBooleanString, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { CHAT_CATEGORY_MAX_LENGTH, DOCUMENT_SOURCE_FILE_MAX_LENGTH, IDocumentUpload } from '@manuals/shared';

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
  @ApiPropertyOptional({ description: 'Comma-separated ISO 639-1 languages to keep from a multilingual manual', example: 'en,uk' })
  @IsOptional()
  @Matches(/^[a-z]{2}(,[a-z]{2})*$/, { message: 'languages must be comma-separated ISO 639-1 codes, e.g. "en,uk"' })
  readonly languages?: string;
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
