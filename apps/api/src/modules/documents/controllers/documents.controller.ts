import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiHeader,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiProduces,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';
import type { Response } from 'express';

import { DOCUMENT_CATEGORIES_MAX, DOCUMENT_UPLOAD_MAX_BYTES, IDocument } from '@manuals/shared';

import { DOCUMENT_FILE_CONTENT_TYPE } from '../../../constants';
import { categoryList } from '../../../helpers/category.helper';
import { RequestId } from '../../session/decorators/request-id.decorator';
import { WorkspaceId } from '../../session/decorators/workspace-id.decorator';
import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { DocumentFileQueryDTO, DocumentUpdateDTO, DocumentUploadDTO } from '../DTOs/document.d-t-o';
import { DocumentsService } from '../services/documents.service';

/**
 * Manuals of the session's workspace
 */
@ApiTags('documents')
@ApiBearerAuth()
@UseGuards(WorkspaceGuard)
@ApiUnauthorizedResponse({ description: 'Missing, invalid or expired session token (`code: invalid_session`)' })
@Controller('documents')
export class DocumentsController {
  /**
   * @param {DocumentsService} documentsService
   */
  constructor(private readonly documentsService: DocumentsService) {}

  /**
   * Uploads a PDF for background processing
   *
   * @param {Express.Multer.File | undefined} file
   * @param {DocumentUploadDTO} body
   * @param {string} workspaceId
   * @param {string | undefined} requestId
   *
   * @returns {Promise<IDocument>}
   */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: DOCUMENT_UPLOAD_MAX_BYTES, files: 1 }, defParamCharset: 'utf8' }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'categories'],
      properties: {
        file: { type: 'string', format: 'binary', description: 'PDF, up to 50 MB' },
        categories: {
          type: 'array',
          items: { type: 'string' },
          example: ['induction_hob', 'kitchen'],
          description: `1 to ${DOCUMENT_CATEGORIES_MAX} categories, the field repeated for each`
        },
        title: { type: 'string', example: 'Electrolux EIV63440BW' },
        languages: { type: 'string', example: 'en,uk', description: 'Languages to keep from a multilingual manual' }
      }
    }
  })
  @ApiOperation({
    summary: 'Upload a manual',
    description:
      'Stores the PDF and processes it in the background: poll GET /api/documents/{id} until `status` is `ready` (or `failed`). ' +
      'A file the workspace already has is returned as is, whatever its name; a new file under a taken name is stored as a new document named "manual (1).pdf".'
  })
  @ApiAcceptedResponse({ description: 'The document, `status: pending` (or the existing one)' })
  @ApiBadRequestResponse({ description: 'No file, not a PDF, or invalid fields' })
  @ApiPayloadTooLargeResponse({ description: 'The file is larger than 50 MB' })
  @ApiConflictResponse({ description: 'The workspace has no API key, or no free name is left for the file' })
  create(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: DocumentUploadDTO,
    @WorkspaceId() workspaceId: string,
    @RequestId() requestId: string | undefined
  ): Promise<IDocument> {
    return this.documentsService.upload(
      workspaceId,
      file,
      { categories: categoryList(body.categories), title: body.title, languages: body.languages },
      requestId
    );
  }

  /**
   * Documents of the workspace
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<IDocument[]>}
   */
  @Get()
  @ApiOperation({ summary: 'List documents', description: 'Every document of the workspace with its state, the newest first' })
  @ApiOkResponse({ description: 'Documents' })
  gets(@WorkspaceId() workspaceId: string): Promise<IDocument[]> {
    return this.documentsService.findAll(workspaceId);
  }

  /**
   * A document with its processing state
   *
   * @param {string} id
   * @param {string} workspaceId
   *
   * @returns {Promise<IDocument>}
   */
  @Get(':id')
  @ApiOperation({ summary: 'Get a document', description: 'Processing state of an upload: pending → processing → ready / failed' })
  @ApiOkResponse({ description: 'The document' })
  @ApiNotFoundResponse({ description: 'No such document in this workspace' })
  get(@Param('id', ParseUUIDPipe) id: string, @WorkspaceId() workspaceId: string): Promise<IDocument> {
    return this.documentsService.findOne(workspaceId, id);
  }

  /**
   * The uploaded file of a document, whole or one byte range of it
   *
   * @param {string} id
   * @param {DocumentFileQueryDTO} query
   * @param {string | undefined} range
   * @param {string | undefined} ifNoneMatch
   * @param {string | undefined} ifRange
   * @param {string} workspaceId
   * @param {Response} response
   *
   * @returns {Promise<StreamableFile | undefined>}
   */
  @Get(':id/file')
  @ApiOperation({
    summary: 'Get the file of a document',
    description:
      'The PDF as it was uploaded, to show a cited page. Supports one byte range (`Range: bytes=0-1023` → 206) for viewers ' +
      'that load pages on demand, and revalidation (`If-None-Match` with the `ETag` → 304). The ETag changes with every new ' +
      'version of the document. `?download=true` saves the file instead of showing it.'
  })
  @ApiProduces(DOCUMENT_FILE_CONTENT_TYPE)
  @ApiHeader({ name: 'Range', required: false, description: 'One byte range, e.g. `bytes=0-1023`; several ranges get the whole file' })
  @ApiHeader({ name: 'If-None-Match', required: false, description: 'ETag of the copy the client has' })
  @ApiHeader({ name: 'If-Range', required: false, description: 'Serve the range only while the file still has this ETag' })
  @ApiOkResponse({ description: 'The whole file', schema: { type: 'string', format: 'binary' } })
  @ApiResponse({ status: HttpStatus.PARTIAL_CONTENT, description: 'The requested range; `Content-Range` says which bytes of how many' })
  @ApiResponse({ status: HttpStatus.NOT_MODIFIED, description: 'The copy of the client is current; no body' })
  @ApiBadRequestResponse({ description: 'Invalid id or `download` value' })
  @ApiNotFoundResponse({ description: 'No such document in this workspace, or its file is not stored' })
  @ApiResponse({ status: HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE, description: 'The range starts past the end of the file; no body' })
  async getFile(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: DocumentFileQueryDTO,
    @Headers('range') range: string | undefined,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Headers('if-range') ifRange: string | undefined,
    @WorkspaceId() workspaceId: string,
    @Res({ passthrough: true }) response: Response
  ): Promise<StreamableFile | undefined> {
    const answer = await this.documentsService.readFile(workspaceId, id, {
      range,
      ifNoneMatch,
      ifRange,
      download: query.download === 'true' || query.download === '1'
    });

    response.status(answer.status).set(answer.headers);

    return answer.file ?? undefined;
  }

  /**
   * Changes the categories of a document
   *
   * @param {string} id
   * @param {DocumentUpdateDTO} body
   * @param {string} workspaceId
   *
   * @returns {Promise<IDocument>}
   */
  @Patch(':id')
  @ApiOperation({
    summary: 'Change the categories of a document',
    description:
      'Replaces all categories of the document with the given ones at once; the document is not indexed again, its chunks and embeddings stay'
  })
  @ApiOkResponse({ description: 'The document with its new categories' })
  @ApiBadRequestResponse({
    description: `No category, more than ${DOCUMENT_CATEGORIES_MAX}, or an empty, too long or comma-containing one`
  })
  @ApiNotFoundResponse({ description: 'No such document in this workspace' })
  @ApiConflictResponse({ description: 'The document is being processed; change its categories when processing ends' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: DocumentUpdateDTO, @WorkspaceId() workspaceId: string): Promise<IDocument> {
    return this.documentsService.update(workspaceId, id, { categories: categoryList(body.categories) });
  }

  /**
   * Deletes a document; it disappears from search at once
   *
   * @param {string} id
   * @param {string} workspaceId
   *
   * @returns {Promise<void>}
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a document', description: 'Removes the document, its chunks, embeddings and file' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({ description: 'No such document in this workspace' })
  @ApiConflictResponse({ description: 'The document is being processed; delete it when processing ends' })
  delete(@Param('id', ParseUUIDPipe) id: string, @WorkspaceId() workspaceId: string): Promise<void> {
    return this.documentsService.delete(workspaceId, id);
  }
}
