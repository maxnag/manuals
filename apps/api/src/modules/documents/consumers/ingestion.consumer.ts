import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PinoLogger } from 'nestjs-pino';

import { DocumentStatusEnum, IngestOutcomeEnum, LOG_REQUEST_ID_KEY } from '@manuals/shared';

import { FILE_STORAGE, INGESTION_QUEUE } from '../../../constants';
import { DocumentRepository } from '../../ingestion/repositories/document.repository';
import { IngestionService } from '../../ingestion/services/ingestion.service';
import type { IFileStorage } from '../../storage/interfaces/file-storage.interface';
import { documentStorageKey } from '../helpers/storage-key.helper';
import { IIngestionJob } from '../interfaces/ingestion-job.interface';

/**
 * Fields of every log line about a job: the upload request it came from. The document id is not bound: the lines
 * name it themselves, and a key bound twice is written twice into one JSON line
 *
 * @param {Job<IIngestionJob>} job
 *
 * @returns {Record<string, string | undefined>}
 */
const jobBindings = (job: Job<IIngestionJob>): Record<string, string | undefined> => ({ [LOG_REQUEST_ID_KEY]: job.data.requestId });

/**
 * Background ingestion of uploaded documents, one at a time: the same pipeline as the CLI.
 * A failed ingestion (broken PDF, no text, provider down after the client's own retries) marks the document failed
 * at once; an exception (database, storage) is retried by the queue and marks it failed after the last attempt
 */
@Processor(INGESTION_QUEUE)
export class IngestionConsumer extends WorkerHost {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(IngestionConsumer.name);

  /**
   * @param {IngestionService} ingestionService
   * @param {DocumentRepository} documentRepository
   * @param {IFileStorage} fileStorage
   * @param {PinoLogger} pinoLogger
   */
  constructor(
    private readonly ingestionService: IngestionService,
    private readonly documentRepository: DocumentRepository,
    @Inject(FILE_STORAGE) private readonly fileStorage: IFileStorage,
    private readonly pinoLogger: PinoLogger
  ) {
    super();
  }

  /**
   * Ingests the uploaded file of the job's document; every line logged meanwhile carries the id of the upload request
   *
   * @param {Job<IIngestionJob>} job
   *
   * @throws {Error} If the database, the storage or the embedding provider fails; the queue retries the job
   *
   * @returns {Promise<void>}
   */
  process(job: Job<IIngestionJob>): Promise<void> {
    return this.pinoLogger.runInContext(() => this.ingest(job), { bindings: jobBindings(job) });
  }

  /**
   * Ingests the uploaded file of the job's document. The document is marked processing before its categories are read:
   * a change of categories locks the document, so it either finishes first and is read here, or sees the document
   * processing and is refused, never lost under the categories this job stores
   *
   * @param {Job<IIngestionJob>} job
   *
   * @throws {Error} If the database, the storage or the embedding provider fails
   *
   * @returns {Promise<void>}
   */
  private async ingest(job: Job<IIngestionJob>): Promise<void> {
    const { workspaceId, documentId, languages } = job.data;

    await this.documentRepository.updateStatus(workspaceId, documentId, DocumentStatusEnum.PROCESSING);

    const document = await this.documentRepository.findById(workspaceId, documentId);

    if (document === null) {
      this.logger.log({ message: 'Document deleted before processing', document_id: documentId });

      return;
    }

    const report = await this.ingestionService.ingest({
      sourceFile: document.source_file,
      content: await this.fileStorage.read(documentStorageKey(workspaceId, documentId)),
      workspaceId,
      categories: document.categories,
      title: document.title ?? undefined,
      languages
    });

    if (report.outcome === IngestOutcomeEnum.UNCHANGED) {
      this.logger.log({ message: 'Document ready, nothing to embed', document_id: documentId, chunks: report.chunks });

      return;
    }

    if (report.outcome !== IngestOutcomeEnum.INGESTED) {
      await this.documentRepository.updateStatus(workspaceId, documentId, DocumentStatusEnum.FAILED, report.note ?? report.outcome);
      this.logger.log({ message: 'Document failed', document_id: documentId, outcome: report.outcome });

      return;
    }

    this.logger.log({
      message: 'Document ready',
      document_id: documentId,
      chunks: report.chunks,
      embedded: report.embedded,
      duration_ms: report.durationMs
    });
  }

  /**
   * A job threw: a retry is only noted; after the last attempt the document is marked failed so it does not stay "processing"
   *
   * @param {Job<IIngestionJob>} job
   * @param {Error} error
   *
   * @returns {Promise<void>}
   */
  @OnWorkerEvent('failed')
  onFailed(job: Job<IIngestionJob>, error: Error): Promise<void> {
    return this.pinoLogger.runInContext(() => this.settleFailure(job, error), { bindings: jobBindings(job) });
  }

  /**
   * Notes a retry, or marks the document failed after the last attempt
   *
   * @param {Job<IIngestionJob>} job
   * @param {Error} error
   *
   * @returns {Promise<void>}
   */
  private async settleFailure(job: Job<IIngestionJob>, error: Error): Promise<void> {
    if (job.attemptsMade < (job.opts.attempts ?? 1)) {
      this.logger.warn({ message: 'Ingestion job failed, will retry', document_id: job.data.documentId, reason: error.message });

      return;
    }

    this.logger.error(`Ingestion job ${job.id} failed after ${job.attemptsMade} attempts: ${error.message}`, error.stack);
    await this.documentRepository.updateStatus(
      job.data.workspaceId,
      job.data.documentId,
      DocumentStatusEnum.FAILED,
      'Processing failed, upload again'
    );
  }
}
