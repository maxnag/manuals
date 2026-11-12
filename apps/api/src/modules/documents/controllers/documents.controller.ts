import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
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
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';

import { DOCUMENT_UPLOAD_MAX_BYTES, IDocument } from '@manuals/shared';

import { RequestId } from '../../session/decorators/request-id.decorator';
import { WorkspaceId } from '../../session/decorators/workspace-id.decorator';
import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { DocumentUploadDTO } from '../DTOs/document.d-t-o';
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
      required: ['file', 'category'],
      properties: {
        file: { type: 'string', format: 'binary', description: 'PDF, up to 50 MB' },
        category: { type: 'string', example: 'induction_hob' },
        title: { type: 'string', example: 'Electrolux EIV63440BW' },
        languages: { type: 'string', example: 'en,uk', description: 'Languages to keep from a multilingual manual' }
      }
    }
  })
  @ApiOperation({
    summary: 'Upload a manual',
    description:
      'Stores the PDF and processes it in the background: poll GET /api/documents/{id} until `status` is `ready` (or `failed`). ' +
      'A file the workspace already has is returned as is; a file of the same name becomes a new version of that document.'
  })
  @ApiAcceptedResponse({ description: 'The document, `status: pending` (or the existing one)' })
  @ApiBadRequestResponse({ description: 'No file, not a PDF, or invalid fields' })
  @ApiPayloadTooLargeResponse({ description: 'The file is larger than 50 MB' })
  create(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: DocumentUploadDTO,
    @WorkspaceId() workspaceId: string,
    @RequestId() requestId: string | undefined
  ): Promise<IDocument> {
    return this.documentsService.upload(workspaceId, file, body, requestId);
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
