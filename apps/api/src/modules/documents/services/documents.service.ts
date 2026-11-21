import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  StreamableFile
} from '@nestjs/common';
import { Queue } from 'bullmq';

import { DocumentStatusEnum, IDocument, IDocumentUpdate, IDocumentUpload } from '@manuals/shared';

import {
  DOCUMENT_FILE_CACHE_CONTROL,
  DOCUMENT_FILE_CONTENT_SECURITY_POLICY,
  DOCUMENT_FILE_CONTENT_TYPE,
  DOCUMENT_FILE_NAME_ATTEMPTS,
  DOCUMENT_PDF_SIGNATURE,
  FILE_STORAGE,
  INGESTION_JOB_ATTEMPTS,
  INGESTION_JOB_BACKOFF_MS,
  INGESTION_QUEUE
} from '../../../constants';
import { sha256 } from '../../../helpers/hash.helper';
import { IPendingDocument } from '../../ingestion/interfaces/document-storage.interface';
import { DocumentRepository } from '../../ingestion/repositories/document.repository';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import type { IFileStorage } from '../../storage/interfaces/file-storage.interface';
import { fileNamePrefix, freeFileName, uploadFileName } from '../helpers/file-name.helper';
import { allowsRange, contentDisposition, isRangeSatisfiable, matchesETag, parseByteRange } from '../helpers/file-response.helper';
import { documentStorageKey } from '../helpers/storage-key.helper';
import { IDocumentFileRequest, IDocumentFileResponse } from '../interfaces/document-file.interface';
import { IIngestionJob } from '../interfaces/ingestion-job.interface';

/**
 * Uploaded manuals: accepts a file, stores it and queues it for ingestion
 */
@Injectable()
export class DocumentsService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(DocumentsService.name);

  /**
   * @param {WorkspaceProvidersService} workspaceProvidersService
   * @param {DocumentRepository} documentRepository
   * @param {IFileStorage} fileStorage
   * @param {Queue<IIngestionJob>} ingestionQueue
   */
  constructor(
    private readonly workspaceProvidersService: WorkspaceProvidersService,
    private readonly documentRepository: DocumentRepository,
    @Inject(FILE_STORAGE) private readonly fileStorage: IFileStorage,
    @InjectQueue(INGESTION_QUEUE) private readonly ingestionQueue: Queue<IIngestionJob>
  ) {}

  /**
   * Accepts a PDF: a document is its content, so a file the workspace already has is returned as is, whatever its name,
   * and any other file becomes a new document, stored and queued. A new file under a taken name gets a numbered one
   *
   * @param {string} workspaceId
   * @param {Express.Multer.File | undefined} file
   * @param {IDocumentUpload} upload
   * @param {string} requestId Id of the upload request; the processing logs it
   *
   * @throws {BadRequestException} If there is no file, or it is not a PDF
   * @throws {ConflictException} If the workspace has no API key and may not use the providers of the server: refused
   * before anything is stored, rather than queued to fail; or if no free name is found for the file
   * @throws {ServiceUnavailableException} If the file cannot be stored or queued
   *
   * @returns {Promise<IDocument>}
   */
  async upload(
    workspaceId: string,
    file: Express.Multer.File | undefined,
    upload: IDocumentUpload,
    requestId?: string
  ): Promise<IDocument> {
    if (file === undefined) {
      throw new BadRequestException('A PDF is required in the "file" field');
    }

    if (file.buffer.subarray(0, DOCUMENT_PDF_SIGNATURE.length).toString('latin1') !== DOCUMENT_PDF_SIGNATURE) {
      throw new BadRequestException('Only PDF files are accepted');
    }

    await this.workspaceProvidersService.forWorkspace(workspaceId);

    const fileHash = sha256(file.buffer);
    const existing = await this.documentRepository.findByHash(workspaceId, fileHash);

    if (existing !== null) {
      this.logger.log({ message: 'Upload is a file the workspace already has', document_id: existing.id });

      return existing;
    }

    const document = await this.createUnderFreeName({
      workspaceId,
      sourceFile: uploadFileName(file.originalname),
      title: upload.title ?? null,
      categories: upload.categories,
      fileHash
    });

    await this.enqueue(workspaceId, document, file.buffer, upload.languages?.split(','), requestId);
    this.logger.log({ message: 'Document queued', document_id: document.id, bytes: file.size });

    return document;
  }

  /**
   * A document of the workspace
   *
   * @param {string} workspaceId
   * @param {string} documentId
   *
   * @throws {NotFoundException} If the workspace has no such document
   *
   * @returns {Promise<IDocument>}
   */
  async findOne(workspaceId: string, documentId: string): Promise<IDocument> {
    const document = await this.documentRepository.findById(workspaceId, documentId);

    if (document === null) {
      throw new NotFoundException('Document not found');
    }

    return document;
  }

  /**
   * The stored file of a document of the workspace, whole or one byte range of it, in any processing state: a document
   * being reindex stays readable. The entity tag is the file hash, so a new version under the same id is a new tag
   *
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {IDocumentFileRequest} request
   *
   * @throws {NotFoundException} If the workspace has no such document or its file is not stored (manuals ingested from
   * the command line keep their files where they were read from)
   *
   * @returns {Promise<IDocumentFileResponse>}
   */
  async readFile(workspaceId: string, documentId: string, request: IDocumentFileRequest): Promise<IDocumentFileResponse> {
    const document = await this.documentRepository.findFile(workspaceId, documentId);
    const key = documentStorageKey(workspaceId, documentId);
    const size = document === null ? null : await this.fileStorage.size(key);

    if (document === null || size === null) {
      throw new NotFoundException('Document not found');
    }

    const etag = `"${document.file_hash}"`;
    const headers = {
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Cache-Control': DOCUMENT_FILE_CACHE_CONTROL,
      'Content-Security-Policy': DOCUMENT_FILE_CONTENT_SECURITY_POLICY,
      'X-Content-Type-Options': 'nosniff'
    };

    if (matchesETag(request.ifNoneMatch, etag)) {
      return { status: HttpStatus.NOT_MODIFIED, headers, file: null };
    }

    const range = allowsRange(request.ifRange, etag) ? parseByteRange(request.range, size) : null;

    if (range !== null && !isRangeSatisfiable(range, size)) {
      return {
        status: HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE,
        headers: { ...headers, 'Content-Range': `bytes */${size}` },
        file: null
      };
    }

    const file = new StreamableFile(this.fileStorage.stream(key, range ?? undefined), {
      type: DOCUMENT_FILE_CONTENT_TYPE,
      disposition: contentDisposition(document.source_file, request.download),
      length: range === null ? size : range.end - range.start + 1
    })
      .setErrorLogger(error =>
        this.logger.warn({ message: 'Document file response failed', document_id: documentId, reason: error.message })
      )
      .setErrorHandler((error, response) => {
        this.logger.warn({ message: 'Document file stream failed', document_id: documentId, reason: error.message });

        if (response.destroyed) {
          return;
        }

        if (response.headersSent) {
          response.destroy?.();

          return;
        }

        response.statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
        response.end();
      });

    this.logger.debug({ message: 'Document file sent', document_id: documentId, bytes: size, range });

    return range === null
      ? { status: HttpStatus.OK, headers, file }
      : { status: HttpStatus.PARTIAL_CONTENT, headers: { ...headers, 'Content-Range': `bytes ${range.start}-${range.end}/${size}` }, file };
  }

  /**
   * Documents of the workspace, the newest first
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<IDocument[]>}
   */
  findAll(workspaceId: string): Promise<IDocument[]> {
    return this.documentRepository.findAll(workspaceId);
  }

  /**
   * Changes the categories of a document without indexing it again: they never reach the embedded text. A document
   * being processed is refused, as for a delete: the running job would overwrite the change with the categories it
   * read when it started; a queued one takes the new categories, its job reads them when it starts
   *
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {IDocumentUpdate} update
   *
   * @throws {NotFoundException} If the workspace has no such document
   * @throws {ConflictException} If the document is being processed
   *
   * @returns {Promise<IDocument>} The document with its new categories
   */
  async update(workspaceId: string, documentId: string, update: IDocumentUpdate): Promise<IDocument> {
    const status = await this.documentRepository.updateCategories(workspaceId, documentId, update.categories);

    if (status === null) {
      throw new NotFoundException('Document not found');
    }

    if (status === DocumentStatusEnum.PROCESSING) {
      throw new ConflictException('The document is being processed, change its categories when processing ends');
    }

    this.logger.log({ message: 'Document categories changed', document_id: documentId, categories: update.categories.length });

    return this.findOne(workspaceId, documentId);
  }

  /**
   * Deletes a document: its chunks and embeddings, its queued job and its file. A document being processed cannot be
   * deleted: the running job would store it again when it finishes
   *
   * @param {string} workspaceId
   * @param {string} documentId
   *
   * @throws {NotFoundException} If the workspace has no such document
   * @throws {ConflictException} If the document is being processed
   *
   * @returns {Promise<void>}
   */
  async delete(workspaceId: string, documentId: string): Promise<void> {
    const document = await this.findOne(workspaceId, documentId);

    if (document.status === DocumentStatusEnum.PROCESSING) {
      throw new ConflictException('The document is being processed, delete it when processing ends');
    }

    if (document.status === DocumentStatusEnum.PENDING) {
      await this.ingestionQueue.remove(documentId);
    }

    await this.documentRepository.delete(workspaceId, documentId);

    try {
      await this.fileStorage.delete(documentStorageKey(workspaceId, documentId));
    } catch (error) {
      this.logger.warn({
        message: 'Document deleted, its file was not',
        document_id: documentId,
        reason: error instanceof Error ? error.message : String(error)
      });
    }

    this.logger.log({ message: 'Document deleted', document_id: documentId });
  }

  /**
   * Queues every settled document of the workspace for ingestion again, e.g. when its embedding model changed:
   * vectors of the old model are not searched with the new one. Unchanged chunks that already have vectors of the
   * new model are not embedded again. The stored file is reused; the languages kept the first time are kept again
   *
   * @param {string} workspaceId
   * @param {string | undefined} requestId Id of the request that changed the model; the processing logs it
   *
   * @throws {Error} If the queue is unavailable
   *
   * @returns {Promise<number>} Documents queued
   */
  async reindex(workspaceId: string, requestId?: string): Promise<number> {
    const documents = (await this.documentRepository.findAll(workspaceId)).filter(
      document => document.status === DocumentStatusEnum.READY || document.status === DocumentStatusEnum.FAILED
    );

    for (const document of documents) {
      await this.documentRepository.updateStatus(workspaceId, document.id, DocumentStatusEnum.PENDING);
      await this.queue(workspaceId, document.id, document.languages.length > 0 ? document.languages : undefined, requestId);
    }

    this.logger.log({ message: 'Documents queued for reindexing', workspace_id: workspaceId, documents: documents.length });

    return documents.length;
  }

  /**
   * Registers the upload under its name, or under the first free numbered one when the name is taken. Another upload
   * may take the chosen name before the insert: the insert then stores nothing, and the next attempt looks again
   *
   * @param {IPendingDocument} pending
   *
   * @throws {ConflictException} If every numbered name is taken, or other uploads took the free one on every attempt
   *
   * @returns {Promise<IDocument>}
   */
  private async createUnderFreeName(pending: IPendingDocument): Promise<IDocument> {
    for (let attempt = 1; attempt <= DOCUMENT_FILE_NAME_ATTEMPTS; attempt++) {
      const taken = await this.documentRepository.findSourceFilesStartingWith(pending.workspaceId, fileNamePrefix(pending.sourceFile));
      const sourceFile = freeFileName(pending.sourceFile, new Set(taken));

      if (sourceFile === null) {
        throw new ConflictException('The workspace has too many files of this name; rename the file and upload it again');
      }

      const document = await this.documentRepository.createPending({ ...pending, sourceFile });

      if (document !== null) {
        return document;
      }

      this.logger.debug({ message: 'Upload name taken meanwhile, looking again', attempt });
    }

    throw new ConflictException('Other uploads of the same name are in progress; upload the file again');
  }

  /**
   * Stores the file and queues its ingestion; on failure the document is marked failed, not left pending forever
   *
   * @param {string} workspaceId
   * @param {IDocument} document
   * @param {Buffer} content
   * @param {string[] | undefined} languages
   * @param {string | undefined} requestId
   *
   * @throws {ServiceUnavailableException} If the storage or the queue is unavailable
   *
   * @returns {Promise<void>}
   */
  private async enqueue(
    workspaceId: string,
    document: IDocument,
    content: Buffer,
    languages: readonly string[] | undefined,
    requestId: string | undefined
  ): Promise<void> {
    try {
      await this.fileStorage.put(documentStorageKey(workspaceId, document.id), content);
      await this.queue(workspaceId, document.id, languages, requestId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);

      this.logger.error(
        `Document ${document.id} could not be stored or queued: ${message}`,
        error instanceof Error ? error.stack : undefined
      );
      await this.documentRepository.updateStatus(workspaceId, document.id, DocumentStatusEnum.FAILED, 'Could not be queued, upload again');

      throw new ServiceUnavailableException(
        { statusCode: HttpStatus.SERVICE_UNAVAILABLE, message: 'The document could not be queued, try again later' },
        { cause: error }
      );
    }
  }

  /**
   * Adds the ingestion job of a document; the document id is the job id, so a document is never queued twice
   *
   * @param {string} workspaceId
   * @param {string} documentId
   * @param {string[] | undefined} languages
   * @param {string | undefined} requestId
   *
   * @throws {Error} If the queue is unavailable
   *
   * @returns {Promise<void>}
   */
  private async queue(
    workspaceId: string,
    documentId: string,
    languages: readonly string[] | undefined,
    requestId?: string
  ): Promise<void> {
    await this.ingestionQueue.add(
      'ingest',
      { workspaceId, documentId, languages, requestId },
      {
        jobId: documentId,
        attempts: INGESTION_JOB_ATTEMPTS,
        backoff: { type: 'exponential', delay: INGESTION_JOB_BACKOFF_MS },
        removeOnComplete: true,
        removeOnFail: true
      }
    );
  }
}
