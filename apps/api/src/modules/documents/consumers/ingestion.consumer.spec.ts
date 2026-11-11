import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bullmq';

import { DocumentStatusEnum, IDocument, IngestOutcomeEnum } from '@manuals/shared';

import { FILE_STORAGE } from '../../../constants';
import { IIngestReport } from '../../ingestion/interfaces/ingest.interface';
import { DocumentRepository } from '../../ingestion/repositories/document.repository';
import { IngestionService } from '../../ingestion/services/ingestion.service';
import type { IFileStorage } from '../../storage/interfaces/file-storage.interface';
import { IIngestionJob } from '../interfaces/ingestion-job.interface';
import { IngestionConsumer } from './ingestion.consumer';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const CONTENT = Buffer.from('%PDF-1.4\n');
const DOCUMENT = createMock<IDocument>({ id: 'doc-1', source_file: 'oven.pdf', category: 'oven', title: null });

/**
 * Report of an ingestion with the given outcome
 */
const reportOf = (outcome: IngestOutcomeEnum, note?: string): IIngestReport =>
  createMock<IIngestReport>({ outcome, note, chunks: 3, embedded: 3, durationMs: 10 });

/**
 * Job of the document after the given number of attempts
 */
const jobOf = (attemptsMade = 0): Job<IIngestionJob> =>
  createMock<Job<IIngestionJob>>({
    id: 'doc-1',
    data: { workspaceId: WORKSPACE_ID, documentId: 'doc-1', languages: ['en'] },
    attemptsMade,
    opts: { attempts: 3 }
  });

describe('IngestionConsumer (unit)', () => {
  let moduleFixture: TestingModule;
  let consumer: IngestionConsumer;
  let ingestionService: IngestionService;
  let documentRepository: DocumentRepository;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        IngestionConsumer,
        { provide: IngestionService, useValue: createMock<IngestionService>() },
        { provide: DocumentRepository, useValue: createMock<DocumentRepository>() },
        { provide: FILE_STORAGE, useValue: createMock<IFileStorage>({ read: () => Promise.resolve(CONTENT) }) }
      ]
    }).compile();

    consumer = moduleFixture.get(IngestionConsumer);
    ingestionService = moduleFixture.get(IngestionService);
    documentRepository = moduleFixture.get(DocumentRepository);
    jest.spyOn(documentRepository, 'findById').mockResolvedValue(DOCUMENT);
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(consumer).toBeDefined();
  });

  describe('process()', () => {
    it('marks the document processing and ingests its stored file with the languages of the job', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');
      const ingestSpy = jest.spyOn(ingestionService, 'ingest').mockResolvedValue(reportOf(IngestOutcomeEnum.INGESTED));

      await consumer.process(jobOf());

      expect(statusSpy.mock.calls).toEqual([[WORKSPACE_ID, 'doc-1', DocumentStatusEnum.PROCESSING]]);
      expect(ingestSpy).toHaveBeenCalledWith(
        expect.objectContaining({ filePath: 'oven.pdf', content: CONTENT, workspaceId: WORKSPACE_ID, category: 'oven', languages: ['en'] })
      );
    });

    it('marks a document whose chunks are all embedded already ready, not failed — the reindex after a key change', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');

      jest.spyOn(ingestionService, 'ingest').mockResolvedValue(reportOf(IngestOutcomeEnum.UNCHANGED, 'same chunks already embedded'));

      await consumer.process(jobOf());

      expect(statusSpy).toHaveBeenLastCalledWith(WORKSPACE_ID, 'doc-1', DocumentStatusEnum.READY);
    });

    it('marks the document failed with the note of a failed ingestion', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');
      const note = 'Your API key was rejected by the provider: check or change it in the settings';

      jest.spyOn(ingestionService, 'ingest').mockResolvedValue(reportOf(IngestOutcomeEnum.FAILED, note));

      await consumer.process(jobOf());

      expect(statusSpy).toHaveBeenLastCalledWith(WORKSPACE_ID, 'doc-1', DocumentStatusEnum.FAILED, note);
    });

    it('skips a document deleted before its job ran', async () => {
      const ingestSpy = jest.spyOn(ingestionService, 'ingest');

      jest.spyOn(documentRepository, 'findById').mockResolvedValue(null);

      await consumer.process(jobOf());

      expect(ingestSpy).not.toHaveBeenCalled();
    });

    it('lets a storage failure through for the queue to retry', async () => {
      jest.spyOn(moduleFixture.get<IFileStorage>(FILE_STORAGE), 'read').mockRejectedValue(new Error('ENOENT'));

      await expect(consumer.process(jobOf())).rejects.toThrow('ENOENT');
    });
  });

  describe('onFailed()', () => {
    it('only notes a failure that will be retried', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');

      await consumer.onFailed(jobOf(1), new Error('database down'));

      expect(statusSpy).not.toHaveBeenCalled();
    });

    it('marks the document failed after the last attempt', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');

      await consumer.onFailed(jobOf(3), new Error('database down'));

      expect(statusSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'doc-1', DocumentStatusEnum.FAILED, expect.any(String));
    });
  });
});
