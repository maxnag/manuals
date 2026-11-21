import { createMock } from '@golevelup/ts-jest';
import { getQueueToken } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  StreamableFile
} from '@nestjs/common';
import type { StreamableHandlerResponse } from '@nestjs/common/file-stream/interfaces';
import { Test, TestingModule } from '@nestjs/testing';
import { Queue } from 'bullmq';
import { Readable } from 'node:stream';

import { DocumentStatusEnum, IDocument } from '@manuals/shared';

import { DOCUMENT_FILE_NAME_ATTEMPTS, DOCUMENT_FILE_NAME_MAX_NUMBER, FILE_STORAGE, INGESTION_QUEUE } from '../../../constants';
import { sha256 } from '../../../helpers/hash.helper';
import { DocumentRepository } from '../../ingestion/repositories/document.repository';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import type { IFileStorage } from '../../storage/interfaces/file-storage.interface';
import { numberedFileName } from '../helpers/file-name.helper';
import { DocumentsService } from './documents.service';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const PDF = Buffer.from('%PDF-1.4\n% test\n');
const REQUEST_ID = '3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81';
const DOCUMENT_ID = '2c4e6a8b-0d1f-4a3c-9e5b-7d9f1b3d5f70';
const FILE_HASH = '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08';
const ETAG = `"${FILE_HASH}"`;
const FILE_SIZE = 1000;
const FILE_HASH_OF_PDF = sha256(PDF);

/**
 * Response of the file route as a stream error handler sees it
 */
const responseOf = (state: Partial<StreamableHandlerResponse>): StreamableHandlerResponse =>
  createMock<StreamableHandlerResponse>({ destroyed: false, headersSent: false, statusCode: 200, ...state });

/**
 * Document of the workspace
 */
const documentOf = (id: string, status: DocumentStatusEnum, languages: string[] = ['en']): IDocument => ({
  id,
  source_file: `${id}.pdf`,
  title: null,
  categories: ['oven'],
  appliance: null,
  languages,
  status,
  error: null,
  page_count: 1,
  chunk_count: 1,
  created_at: '2026-11-11T10:00:00.000Z',
  updated_at: '2026-11-11T10:00:00.000Z'
});

/**
 * Uploaded file as Multer passes it
 */
const fileOf = (buffer: Buffer, originalname = 'oven.pdf'): Express.Multer.File =>
  createMock<Express.Multer.File>({ buffer, originalname, size: buffer.length });

describe('DocumentsService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: DocumentsService;
  let workspaceProvidersService: WorkspaceProvidersService;
  let documentRepository: DocumentRepository;
  let fileStorage: IFileStorage;
  let ingestionQueue: Queue;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        DocumentsService,
        {
          provide: WorkspaceProvidersService,
          useValue: createMock<WorkspaceProvidersService>({ forWorkspace: () => Promise.resolve(createMock<IWorkspaceProviders>()) })
        },
        { provide: DocumentRepository, useValue: createMock<DocumentRepository>() },
        { provide: FILE_STORAGE, useValue: createMock<IFileStorage>() },
        { provide: getQueueToken(INGESTION_QUEUE), useValue: createMock<Queue>() }
      ]
    }).compile();

    service = moduleFixture.get(DocumentsService);
    workspaceProvidersService = moduleFixture.get(WorkspaceProvidersService);
    documentRepository = moduleFixture.get(DocumentRepository);
    fileStorage = moduleFixture.get(FILE_STORAGE);
    ingestionQueue = moduleFixture.get(getQueueToken(INGESTION_QUEUE));
    jest.spyOn(documentRepository, 'findByHash').mockResolvedValue(null);
    jest.spyOn(documentRepository, 'findSourceFilesStartingWith').mockResolvedValue([]);
    jest.spyOn(documentRepository, 'createPending').mockResolvedValue(documentOf('doc-1', DocumentStatusEnum.PENDING));
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('upload()', () => {
    it('stores the file and queues it with the id of the upload request, the document id being the job id', async () => {
      const putSpy = jest.spyOn(fileStorage, 'put');
      const addSpy = jest.spyOn(ingestionQueue, 'add');

      await expect(
        service.upload(WORKSPACE_ID, fileOf(PDF), { categories: ['oven'], languages: 'en,uk' }, REQUEST_ID)
      ).resolves.toMatchObject({
        id: 'doc-1'
      });
      expect(putSpy).toHaveBeenCalledWith(`${WORKSPACE_ID}/doc-1.pdf`, PDF);
      expect(addSpy).toHaveBeenCalledWith(
        'ingest',
        { workspaceId: WORKSPACE_ID, documentId: 'doc-1', languages: ['en', 'uk'], requestId: REQUEST_ID },
        expect.objectContaining({ jobId: 'doc-1' })
      );
    });

    it('refuses a workspace without an API key with 409 before anything is stored or queued', async () => {
      const createSpy = jest.spyOn(documentRepository, 'createPending');
      const putSpy = jest.spyOn(fileStorage, 'put');
      const addSpy = jest.spyOn(ingestionQueue, 'add');

      jest.spyOn(workspaceProvidersService, 'forWorkspace').mockRejectedValue(new ConflictException());

      await expect(service.upload(WORKSPACE_ID, fileOf(PDF), { categories: ['oven'] })).rejects.toBeInstanceOf(ConflictException);
      expect(createSpy).not.toHaveBeenCalled();
      expect(putSpy).not.toHaveBeenCalled();
      expect(addSpy).not.toHaveBeenCalled();
    });

    it.each([
      ['no file', undefined],
      ['a file that is not a PDF', fileOf(Buffer.from('PK\u0003\u0004 zip'))]
    ])('refuses %s with 400', async (_case, file) => {
      await expect(service.upload(WORKSPACE_ID, file, { categories: ['oven'] })).rejects.toBeInstanceOf(BadRequestException);
    });

    it('returns the document the workspace already has for the same file', async () => {
      const existing = documentOf('doc-0', DocumentStatusEnum.READY);
      const createSpy = jest.spyOn(documentRepository, 'createPending');

      jest.spyOn(documentRepository, 'findByHash').mockResolvedValue(existing);

      await expect(service.upload(WORKSPACE_ID, fileOf(PDF), { categories: ['oven'] })).resolves.toBe(existing);
      expect(createSpy).not.toHaveBeenCalled();
    });

    it('registers the upload under its own name when no document of the workspace has it', async () => {
      const findSpy = jest.spyOn(documentRepository, 'findSourceFilesStartingWith').mockResolvedValue(['oven-hob.pdf']);
      const createSpy = jest.spyOn(documentRepository, 'createPending');

      await service.upload(WORKSPACE_ID, fileOf(PDF, 'oven.pdf'), { categories: ['oven'], title: 'Oven' });

      expect(findSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'oven');
      expect(createSpy).toHaveBeenCalledWith({
        workspaceId: WORKSPACE_ID,
        sourceFile: 'oven.pdf',
        title: 'Oven',
        categories: ['oven'],
        fileHash: FILE_HASH_OF_PDF
      });
    });

    it('registers a new file under a taken name as a new document with the first free number', async () => {
      const createSpy = jest.spyOn(documentRepository, 'createPending');

      jest.spyOn(documentRepository, 'findSourceFilesStartingWith').mockResolvedValue(['oven.pdf', 'oven (1).pdf']);

      await service.upload(WORKSPACE_ID, fileOf(PDF, 'oven.pdf'), { categories: ['oven'] });

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ sourceFile: 'oven (2).pdf' }));
    });

    it('looks for a free name again when another upload takes the chosen one first', async () => {
      const putSpy = jest.spyOn(fileStorage, 'put');
      const createSpy = jest
        .spyOn(documentRepository, 'createPending')
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(documentOf('doc-2', DocumentStatusEnum.PENDING));

      jest.spyOn(documentRepository, 'findSourceFilesStartingWith').mockResolvedValueOnce([]).mockResolvedValueOnce(['oven.pdf']);

      await expect(service.upload(WORKSPACE_ID, fileOf(PDF, 'oven.pdf'), { categories: ['oven'] })).resolves.toMatchObject({ id: 'doc-2' });
      expect(createSpy.mock.calls.map(([pending]) => pending.sourceFile)).toEqual(['oven.pdf', 'oven (1).pdf']);
      expect(putSpy).toHaveBeenCalledTimes(1);
      expect(putSpy).toHaveBeenCalledWith(`${WORKSPACE_ID}/doc-2.pdf`, PDF);
    });

    it(`answers 409 and stores nothing when other uploads take the free name on all ${DOCUMENT_FILE_NAME_ATTEMPTS} attempts`, async () => {
      const createSpy = jest.spyOn(documentRepository, 'createPending').mockResolvedValue(null);
      const putSpy = jest.spyOn(fileStorage, 'put');
      const addSpy = jest.spyOn(ingestionQueue, 'add');

      jest.spyOn(documentRepository, 'findSourceFilesStartingWith').mockResolvedValue([]);

      await expect(service.upload(WORKSPACE_ID, fileOf(PDF), { categories: ['oven'] })).rejects.toBeInstanceOf(ConflictException);
      expect(createSpy).toHaveBeenCalledTimes(DOCUMENT_FILE_NAME_ATTEMPTS);
      expect(putSpy).not.toHaveBeenCalled();
      expect(addSpy).not.toHaveBeenCalled();
    });

    it('answers 409 and stores nothing when every numbered name is taken', async () => {
      const createSpy = jest.spyOn(documentRepository, 'createPending');
      const putSpy = jest.spyOn(fileStorage, 'put');

      jest
        .spyOn(documentRepository, 'findSourceFilesStartingWith')
        .mockResolvedValue(Array.from({ length: DOCUMENT_FILE_NAME_MAX_NUMBER + 1 }, (_, number) => numberedFileName('oven.pdf', number)));

      await expect(service.upload(WORKSPACE_ID, fileOf(PDF, 'oven.pdf'), { categories: ['oven'] })).rejects.toBeInstanceOf(
        ConflictException
      );
      expect(createSpy).not.toHaveBeenCalled();
      expect(putSpy).not.toHaveBeenCalled();
    });

    it('marks the document failed and answers 503 when the file cannot be stored', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');

      jest.spyOn(fileStorage, 'put').mockRejectedValue(new Error('disk full'));

      await expect(service.upload(WORKSPACE_ID, fileOf(PDF), { categories: ['oven'] })).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(statusSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'doc-1', DocumentStatusEnum.FAILED, expect.any(String));
    });
  });

  describe('reindex()', () => {
    it('queues the ready and failed documents again with their languages and the request id, and skips those in progress', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');
      const addSpy = jest.spyOn(ingestionQueue, 'add');

      jest
        .spyOn(documentRepository, 'findAll')
        .mockResolvedValue([
          documentOf('ready', DocumentStatusEnum.READY, ['uk', 'en']),
          documentOf('failed', DocumentStatusEnum.FAILED, []),
          documentOf('pending', DocumentStatusEnum.PENDING),
          documentOf('processing', DocumentStatusEnum.PROCESSING)
        ]);

      await expect(service.reindex(WORKSPACE_ID, REQUEST_ID)).resolves.toBe(2);
      expect(statusSpy.mock.calls).toEqual([
        [WORKSPACE_ID, 'ready', DocumentStatusEnum.PENDING],
        [WORKSPACE_ID, 'failed', DocumentStatusEnum.PENDING]
      ]);
      expect(addSpy).toHaveBeenNthCalledWith(
        1,
        'ingest',
        { workspaceId: WORKSPACE_ID, documentId: 'ready', languages: ['uk', 'en'], requestId: REQUEST_ID },
        expect.objectContaining({ jobId: 'ready' })
      );
      expect(addSpy).toHaveBeenNthCalledWith(
        2,
        'ingest',
        { workspaceId: WORKSPACE_ID, documentId: 'failed', languages: undefined, requestId: REQUEST_ID },
        expect.objectContaining({ jobId: 'failed' })
      );
    });

    it('does nothing for a workspace without documents', async () => {
      const addSpy = jest.spyOn(ingestionQueue, 'add');

      jest.spyOn(documentRepository, 'findAll').mockResolvedValue([]);

      await expect(service.reindex(WORKSPACE_ID)).resolves.toBe(0);
      expect(addSpy).not.toHaveBeenCalled();
    });
  });

  describe('findOne()', () => {
    it('returns a document of the workspace and answers 404 for any other', async () => {
      const document = documentOf('doc-1', DocumentStatusEnum.READY);
      const findSpy = jest.spyOn(documentRepository, 'findById').mockResolvedValueOnce(document).mockResolvedValueOnce(null);

      await expect(service.findOne(WORKSPACE_ID, 'doc-1')).resolves.toBe(document);
      await expect(service.findOne(WORKSPACE_ID, 'doc-2')).rejects.toBeInstanceOf(NotFoundException);
      expect(findSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'doc-1');
    });
  });

  describe('update()', () => {
    it('changes the categories of a document of the workspace and returns it as it is now', async () => {
      const document = { ...documentOf('doc-1', DocumentStatusEnum.READY), categories: ['Kitchen', 'oven'] };
      const updateSpy = jest.spyOn(documentRepository, 'updateCategories').mockResolvedValue(DocumentStatusEnum.READY);
      const logSpy = jest.spyOn(Logger.prototype, 'log');

      jest.spyOn(documentRepository, 'findById').mockResolvedValue(document);

      await expect(service.update(WORKSPACE_ID, 'doc-1', { categories: ['kitchen', 'oven'] })).resolves.toBe(document);
      expect(updateSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'doc-1', ['kitchen', 'oven']);
      expect(logSpy).toHaveBeenCalledWith({ message: 'Document categories changed', document_id: 'doc-1', categories: 2 });
    });

    it('changes a queued document: its job reads the categories when it starts', async () => {
      jest.spyOn(documentRepository, 'updateCategories').mockResolvedValue(DocumentStatusEnum.PENDING);
      jest.spyOn(documentRepository, 'findById').mockResolvedValue(documentOf('doc-1', DocumentStatusEnum.PENDING));

      await expect(service.update(WORKSPACE_ID, 'doc-1', { categories: ['oven'] })).resolves.toMatchObject({ id: 'doc-1' });
    });

    it('answers 404 for a document the workspace does not have', async () => {
      jest.spyOn(documentRepository, 'updateCategories').mockResolvedValue(null);

      await expect(service.update(WORKSPACE_ID, 'doc-2', { categories: ['oven'] })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses a document being processed with 409, logging no change', async () => {
      const logSpy = jest.spyOn(Logger.prototype, 'log');

      jest.spyOn(documentRepository, 'updateCategories').mockResolvedValue(DocumentStatusEnum.PROCESSING);

      await expect(service.update(WORKSPACE_ID, 'doc-1', { categories: ['oven'] })).rejects.toThrow(
        'The document is being processed, change its categories when processing ends'
      );
      expect(logSpy).not.toHaveBeenCalled();
    });
  });

  describe('delete()', () => {
    it('removes the queued job of a pending document, then the document and its file', async () => {
      const removeSpy = jest.spyOn(ingestionQueue, 'remove');
      const deleteSpy = jest.spyOn(documentRepository, 'delete');
      const fileSpy = jest.spyOn(fileStorage, 'delete');

      jest.spyOn(documentRepository, 'findById').mockResolvedValue(documentOf('doc-1', DocumentStatusEnum.PENDING));

      await service.delete(WORKSPACE_ID, 'doc-1');

      expect(removeSpy).toHaveBeenCalledWith('doc-1');
      expect(deleteSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'doc-1');
      expect(fileSpy).toHaveBeenCalledWith(`${WORKSPACE_ID}/doc-1.pdf`);
    });

    it('refuses a document being processed with 409', async () => {
      jest.spyOn(documentRepository, 'findById').mockResolvedValue(documentOf('doc-1', DocumentStatusEnum.PROCESSING));

      await expect(service.delete(WORKSPACE_ID, 'doc-1')).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('readFile()', () => {
    let streamSpy: jest.SpyInstance;

    beforeEach(() => {
      jest.spyOn(documentRepository, 'findFile').mockResolvedValue({ source_file: 'Інструкція.pdf', file_hash: FILE_HASH });
      jest.spyOn(fileStorage, 'size').mockResolvedValue(FILE_SIZE);
      streamSpy = jest.spyOn(fileStorage, 'stream').mockReturnValue(Readable.from([Buffer.from('%PDF')]));
      jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    });

    it('sends the whole file with its version, caching and safety headers', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false });

      expect(answer.status).toBe(HttpStatus.OK);
      expect(answer.headers).toEqual({
        'Accept-Ranges': 'bytes',
        ETag: ETAG,
        'Cache-Control': 'private, no-cache',
        'Content-Security-Policy': 'sandbox',
        'X-Content-Type-Options': 'nosniff'
      });
      expect(answer.file).toBeInstanceOf(StreamableFile);
      expect(answer.file?.getHeaders()).toEqual({
        type: 'application/pdf',
        disposition: `inline; filename="__________.pdf"; filename*=UTF-8''%D0%86%D0%BD%D1%81%D1%82%D1%80%D1%83%D0%BA%D1%86%D1%96%D1%8F.pdf`,
        length: FILE_SIZE
      });
      expect(streamSpy).toHaveBeenCalledWith(`${WORKSPACE_ID}/${DOCUMENT_ID}.pdf`, undefined);
    });

    it('reads the document and its file only in the workspace of the session', async () => {
      const findFileSpy = jest.spyOn(documentRepository, 'findFile');
      const sizeSpy = jest.spyOn(fileStorage, 'size');

      await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false });

      expect(findFileSpy).toHaveBeenCalledWith(WORKSPACE_ID, DOCUMENT_ID);
      expect(sizeSpy).toHaveBeenCalledWith(`${WORKSPACE_ID}/${DOCUMENT_ID}.pdf`);
    });

    it('saves the file as an attachment when a download is asked', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: true });

      expect(answer.file?.getHeaders().disposition).toMatch(/^attachment; /);
    });

    it('sends one byte range with 206, its Content-Range and its length', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { range: 'bytes=0-99', download: false });

      expect(answer.status).toBe(HttpStatus.PARTIAL_CONTENT);
      expect(answer.headers['Content-Range']).toBe(`bytes 0-99/${FILE_SIZE}`);
      expect(answer.file?.getHeaders().length).toBe(100);
      expect(streamSpy).toHaveBeenCalledWith(`${WORKSPACE_ID}/${DOCUMENT_ID}.pdf`, { start: 0, end: 99 });
    });

    it('answers 416 with the size of the file for a range past its end, without a body', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { range: `bytes=${FILE_SIZE}-`, download: false });

      expect(answer.status).toBe(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
      expect(answer.headers['Content-Range']).toBe(`bytes */${FILE_SIZE}`);
      expect(answer.file).toBeNull();
      expect(streamSpy).not.toHaveBeenCalled();
    });

    it('sends the whole file for a range it does not serve (several ranges)', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { range: 'bytes=0-9,20-29', download: false });

      expect(answer.status).toBe(HttpStatus.OK);
      expect(answer.file?.getHeaders().length).toBe(FILE_SIZE);
    });

    it('answers 304 without a body when the copy of the client is current', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { ifNoneMatch: `W/${ETAG}`, download: false });

      expect(answer.status).toBe(HttpStatus.NOT_MODIFIED);
      expect(answer.headers.ETag).toBe(ETAG);
      expect(answer.file).toBeNull();
      expect(streamSpy).not.toHaveBeenCalled();
    });

    it('checks If-None-Match before the range: a current copy needs no bytes at all', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { ifNoneMatch: ETAG, range: 'bytes=0-9', download: false });

      expect(answer.status).toBe(HttpStatus.NOT_MODIFIED);
    });

    it('sends the range while If-Range names the current version', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { range: 'bytes=0-9', ifRange: ETAG, download: false });

      expect(answer.status).toBe(HttpStatus.PARTIAL_CONTENT);
    });

    it('sends the whole new version when If-Range names an old one, so no parts of two versions mix', async () => {
      const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { range: 'bytes=0-9', ifRange: '"old"', download: false });

      expect(answer.status).toBe(HttpStatus.OK);
      expect(answer.headers['Content-Range']).toBeUndefined();
      expect(answer.file?.getHeaders().length).toBe(FILE_SIZE);
    });

    it('answers 404 for a document that is not in the workspace, without looking for a file', async () => {
      jest.spyOn(documentRepository, 'findFile').mockResolvedValue(null);
      const sizeSpy = jest.spyOn(fileStorage, 'size');

      await expect(service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false })).rejects.toBeInstanceOf(NotFoundException);
      expect(sizeSpy).not.toHaveBeenCalled();
    });

    it('answers 404 for a document whose file is not stored', async () => {
      jest.spyOn(fileStorage, 'size').mockResolvedValue(null);

      await expect(service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets a storage failure other than a missing file through', async () => {
      jest.spyOn(fileStorage, 'size').mockRejectedValue(new Error('EACCES'));

      await expect(service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false })).rejects.toThrow('EACCES');
    });

    describe('a stream that fails', () => {
      const failure = new Error('EIO: /var/uploads/secret-name.pdf');

      it('answers 500 without the error, when nothing is sent yet', async () => {
        const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false });
        const response = responseOf({});
        const endSpy = jest.spyOn(response, 'end');
        const sendSpy = jest.spyOn(response, 'send');

        answer.file?.errorHandler(failure, response);

        expect(response.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
        expect(endSpy).toHaveBeenCalledWith();
        expect(sendSpy).not.toHaveBeenCalled();
      });

      it('cuts the connection when part of the file is already sent', async () => {
        const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false });
        const response = responseOf({ headersSent: true });
        const destroySpy = jest.spyOn(response, 'destroy');
        const endSpy = jest.spyOn(response, 'end');

        answer.file?.errorHandler(failure, response);

        expect(destroySpy).toHaveBeenCalled();
        expect(endSpy).not.toHaveBeenCalled();
      });

      it('does nothing more on a connection the client has closed', async () => {
        const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false });
        const response = responseOf({ destroyed: true });
        const endSpy = jest.spyOn(response, 'end');
        const destroySpy = jest.spyOn(response, 'destroy');

        answer.file?.errorHandler(failure, response);

        expect(endSpy).not.toHaveBeenCalled();
        expect(destroySpy).not.toHaveBeenCalled();
        expect(response.statusCode).toBe(HttpStatus.OK);
      });

      it('logs the failure by document id and reason as a warning, not the error object', async () => {
        const warnSpy = jest.spyOn(Logger.prototype, 'warn');
        const answer = await service.readFile(WORKSPACE_ID, DOCUMENT_ID, { download: false });

        answer.file?.errorLogger(failure);
        answer.file?.errorHandler(failure, responseOf({}));

        expect(warnSpy).toHaveBeenCalledTimes(2);
        expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ document_id: DOCUMENT_ID, reason: failure.message }));
        expect(warnSpy.mock.calls.every(([entry]) => typeof entry === 'object' && !(entry instanceof Error))).toBe(true);
      });
    });
  });
});
