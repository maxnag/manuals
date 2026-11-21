import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Job } from 'bullmq';
import { PinoLogger } from 'nestjs-pino';

import { DocumentStatusEnum, IDocument, IngestOutcomeEnum, LOG_REQUEST_ID_KEY } from '@manuals/shared';

import { FILE_STORAGE } from '../../../constants';
import { IIngestReport } from '../../ingestion/interfaces/ingest.interface';
import { DocumentRepository } from '../../ingestion/repositories/document.repository';
import { IngestionService } from '../../ingestion/services/ingestion.service';
import type { IFileStorage } from '../../storage/interfaces/file-storage.interface';
import { IIngestionJob } from '../interfaces/ingestion-job.interface';
import { IngestionConsumer } from './ingestion.consumer';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const REQUEST_ID = '3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81';
const CONTENT = Buffer.from('%PDF-1.4\n');
const DOCUMENT = createMock<IDocument>({ id: 'doc-1', source_file: 'oven.pdf', categories: ['oven'], title: null });

/**
 * Report of an ingestion with the given outcome
 */
const reportOf = (outcome: IngestOutcomeEnum, note?: string): IIngestReport =>
  createMock<IIngestReport>({ outcome, note, chunks: 3, embedded: 3, durationMs: 10 });

/**
 * Job of the document after the given number of attempts, queued by an upload request unless the data says otherwise
 */
const jobOf = (attemptsMade = 0, data: Partial<IIngestionJob> = {}): Job<IIngestionJob> =>
  createMock<Job<IIngestionJob>>({
    id: 'doc-1',
    data: { workspaceId: WORKSPACE_ID, documentId: 'doc-1', languages: ['en'], requestId: REQUEST_ID, ...data },
    attemptsMade,
    opts: { attempts: 3 }
  });

describe('IngestionConsumer (unit)', () => {
  let moduleFixture: TestingModule;
  let consumer: IngestionConsumer;
  let ingestionService: IngestionService;
  let documentRepository: DocumentRepository;
  let pinoLogger: PinoLogger;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        IngestionConsumer,
        { provide: IngestionService, useValue: createMock<IngestionService>() },
        { provide: DocumentRepository, useValue: createMock<DocumentRepository>() },
        { provide: FILE_STORAGE, useValue: createMock<IFileStorage>({ read: () => Promise.resolve(CONTENT) }) },
        { provide: PinoLogger, useValue: createMock<PinoLogger>() }
      ]
    }).compile();

    consumer = moduleFixture.get(IngestionConsumer);
    pinoLogger = moduleFixture.get(PinoLogger);
    jest.spyOn(pinoLogger, 'runInContext').mockImplementation(fn => fn());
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
        expect.objectContaining({
          sourceFile: 'oven.pdf',
          content: CONTENT,
          workspaceId: WORKSPACE_ID,
          categories: ['oven'],
          languages: ['en']
        })
      );
    });

    it('marks the document processing before it reads its categories, so a change of categories is either read or refused, never lost', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');
      const findSpy = jest.spyOn(documentRepository, 'findById');

      jest.spyOn(ingestionService, 'ingest').mockResolvedValue(reportOf(IngestOutcomeEnum.INGESTED));

      await consumer.process(jobOf());

      expect(statusSpy.mock.invocationCallOrder[0]).toBeLessThan(findSpy.mock.invocationCallOrder[0] ?? 0);
    });

    it('does not mark failed a document whose chunks are all embedded already: the ingestion left it ready — the reindex after a key change', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');

      jest.spyOn(ingestionService, 'ingest').mockResolvedValue(reportOf(IngestOutcomeEnum.UNCHANGED, 'same chunks already embedded'));

      await consumer.process(jobOf());

      expect(statusSpy.mock.calls).toEqual([[WORKSPACE_ID, 'doc-1', DocumentStatusEnum.PROCESSING]]);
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

    it('runs the ingestion in a log context bound to the id of the request that queued the job', async () => {
      const contextSpy = jest.spyOn(pinoLogger, 'runInContext').mockImplementation(() => undefined);
      const ingestSpy = jest.spyOn(ingestionService, 'ingest');

      await consumer.process(jobOf());

      expect(contextSpy).toHaveBeenCalledWith(expect.any(Function), { bindings: { [LOG_REQUEST_ID_KEY]: REQUEST_ID } });
      expect(ingestSpy).not.toHaveBeenCalled();
    });

    it('binds no request id to a job queued without one', async () => {
      const contextSpy = jest.spyOn(pinoLogger, 'runInContext');

      jest.spyOn(ingestionService, 'ingest').mockResolvedValue(reportOf(IngestOutcomeEnum.INGESTED));

      await consumer.process(jobOf(0, { requestId: undefined }));

      expect(contextSpy).toHaveBeenCalledWith(expect.any(Function), { bindings: { [LOG_REQUEST_ID_KEY]: undefined } });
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

    it('settles the failure in a log context bound to the id of the request that queued the job', async () => {
      const contextSpy = jest.spyOn(pinoLogger, 'runInContext').mockImplementation(() => undefined);
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');

      await consumer.onFailed(jobOf(3), new Error('database down'));

      expect(contextSpy).toHaveBeenCalledWith(expect.any(Function), { bindings: { [LOG_REQUEST_ID_KEY]: REQUEST_ID } });
      expect(statusSpy).not.toHaveBeenCalled();
    });
  });
});
