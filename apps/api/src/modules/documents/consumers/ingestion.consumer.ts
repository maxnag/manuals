import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';

import { DocumentStatusEnum, IngestOutcomeEnum } from '@manuals/shared';

import { FILE_STORAGE, INGESTION_QUEUE } from '../../../constants';
import { DocumentRepository } from '../../ingestion/repositories/document.repository';
import { IngestionService } from '../../ingestion/services/ingestion.service';
import type { IFileStorage } from '../../storage/interfaces/file-storage.interface';
import { documentStorageKey } from '../helpers/storage-key.helper';
import { IIngestionJob } from '../interfaces/ingestion-job.interface';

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
   */
  constructor(
    private readonly ingestionService: IngestionService,
    private readonly documentRepository: DocumentRepository,
    @Inject(FILE_STORAGE) private readonly fileStorage: IFileStorage
  ) {
    super();
  }

  /**
   * Ingests the uploaded file of the job's document
   *
   * @param {Job<IIngestionJob>} job
   *
   * @throws {Error} If the database or the storage fails; the queue retries the job
   *
   * @returns {Promise<void>}
   */
  async process(job: Job<IIngestionJob>): Promise<void> {
    const { workspaceId, documentId, languages } = job.data;
    const document = await this.documentRepository.findById(workspaceId, documentId);

    if (document === null) {
      this.logger.log({ message: 'Document deleted before processing', document_id: documentId });

      return;
    }

    await this.documentRepository.updateStatus(workspaceId, documentId, DocumentStatusEnum.PROCESSING);

    const report = await this.ingestionService.ingest({
      filePath: document.source_file,
      content: await this.fileStorage.read(documentStorageKey(workspaceId, documentId)),
      workspaceId,
      category: document.category,
      title: document.title ?? undefined,
      languages
    });

    if (report.outcome === IngestOutcomeEnum.UNCHANGED) {
      await this.documentRepository.updateStatus(workspaceId, documentId, DocumentStatusEnum.READY);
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
  async onFailed(job: Job<IIngestionJob>, error: Error): Promise<void> {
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
