import { createMock } from '@golevelup/ts-jest';
import { BadRequestException, ConflictException, HttpStatus, NotFoundException, StreamableFile } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import type { Response } from 'express';

import { DocumentStatusEnum, IDocument } from '@manuals/shared';

import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { DocumentsService } from '../services/documents.service';
import { DocumentsController } from './documents.controller';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const DOCUMENT_ID = '2c4e6a8b-0d1f-4a3c-9e5b-7d9f1b3d5f70';
const REQUEST_ID = '3f2a9c4e-8d1b-4e6f-a7c5-0b9e2d4f6a81';

const DOCUMENT: IDocument = {
  id: DOCUMENT_ID,
  source_file: 'oven.pdf',
  title: null,
  categories: ['oven'],
  appliance: null,
  languages: ['en'],
  status: DocumentStatusEnum.READY,
  error: null,
  page_count: 12,
  chunk_count: 30,
  created_at: '2026-11-19T10:00:00.000Z',
  updated_at: '2026-11-19T10:00:00.000Z'
};

/**
 * Express response whose status and headers the file route sets
 */
const responseMock = (): Response => {
  const response = createMock<Response>();

  jest.spyOn(response, 'status').mockReturnValue(response);
  jest.spyOn(response, 'set').mockReturnValue(response);

  return response;
};

describe('DocumentsController (unit)', () => {
  let moduleFixture: TestingModule;
  let controller: DocumentsController;
  let documentsService: DocumentsService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      controllers: [DocumentsController],
      providers: [{ provide: DocumentsService, useValue: createMock<DocumentsService>() }]
    })
      .overrideGuard(WorkspaceGuard)
      .useValue(createMock<WorkspaceGuard>())
      .compile();

    controller = moduleFixture.get(DocumentsController);
    documentsService = moduleFixture.get(DocumentsService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it("uploads the file into the session's workspace with the request id", async () => {
      const file = createMock<Express.Multer.File>();
      const uploadSpy = jest.spyOn(documentsService, 'upload').mockResolvedValue(DOCUMENT);

      await expect(controller.create(file, { categories: ['oven'] }, WORKSPACE_ID, REQUEST_ID)).resolves.toBe(DOCUMENT);
      expect(uploadSpy).toHaveBeenCalledWith(WORKSPACE_ID, file, { categories: ['oven'] }, REQUEST_ID);
    });

    it('lets a refused upload through', async () => {
      jest.spyOn(documentsService, 'upload').mockRejectedValue(new BadRequestException('Not a PDF'));

      await expect(controller.create(undefined, { categories: ['oven'] }, WORKSPACE_ID, undefined)).rejects.toBeInstanceOf(
        BadRequestException
      );
    });
  });

  describe('gets', () => {
    it("lists the documents of the session's workspace", async () => {
      const findAllSpy = jest.spyOn(documentsService, 'findAll').mockResolvedValue([DOCUMENT]);

      await expect(controller.gets(WORKSPACE_ID)).resolves.toEqual([DOCUMENT]);
      expect(findAllSpy).toHaveBeenCalledWith(WORKSPACE_ID);
    });

    it('lets a failure through', async () => {
      jest.spyOn(documentsService, 'findAll').mockRejectedValue(new Error('database is down'));

      await expect(controller.gets(WORKSPACE_ID)).rejects.toThrow('database is down');
    });
  });

  describe('get', () => {
    it("reads one document of the session's workspace", async () => {
      const findOneSpy = jest.spyOn(documentsService, 'findOne').mockResolvedValue(DOCUMENT);

      await expect(controller.get(DOCUMENT_ID, WORKSPACE_ID)).resolves.toBe(DOCUMENT);
      expect(findOneSpy).toHaveBeenCalledWith(WORKSPACE_ID, DOCUMENT_ID);
    });

    it('lets 404 through', async () => {
      jest.spyOn(documentsService, 'findOne').mockRejectedValue(new NotFoundException());

      await expect(controller.get(DOCUMENT_ID, WORKSPACE_ID)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getFile', () => {
    it('passes the conditional headers on, then sets the status and headers of the answer and returns the file', async () => {
      const file = new StreamableFile(Buffer.from('%PDF'));
      const headers = { ETag: '"hash"', 'Content-Range': 'bytes 0-3/10' };
      const readFileSpy = jest.spyOn(documentsService, 'readFile').mockResolvedValue({ status: HttpStatus.PARTIAL_CONTENT, headers, file });
      const response = responseMock();
      const statusSpy = jest.spyOn(response, 'status');
      const setSpy = jest.spyOn(response, 'set');

      await expect(controller.getFile(DOCUMENT_ID, {}, 'bytes=0-3', '"old"', '"hash"', WORKSPACE_ID, response)).resolves.toBe(file);
      expect(readFileSpy).toHaveBeenCalledWith(WORKSPACE_ID, DOCUMENT_ID, {
        range: 'bytes=0-3',
        ifNoneMatch: '"old"',
        ifRange: '"hash"',
        download: false
      });
      expect(statusSpy).toHaveBeenCalledWith(HttpStatus.PARTIAL_CONTENT);
      expect(setSpy).toHaveBeenCalledWith(headers);
    });

    it('returns no body for an answer without a file (304, 416)', async () => {
      jest.spyOn(documentsService, 'readFile').mockResolvedValue({ status: HttpStatus.NOT_MODIFIED, headers: {}, file: null });
      const response = responseMock();
      const statusSpy = jest.spyOn(response, 'status');

      await expect(controller.getFile(DOCUMENT_ID, {}, undefined, '"hash"', undefined, WORKSPACE_ID, response)).resolves.toBeUndefined();
      expect(statusSpy).toHaveBeenCalledWith(HttpStatus.NOT_MODIFIED);
    });

    it.each([
      ['true', true],
      ['1', true],
      ['false', false],
      ['0', false],
      [undefined, false]
    ])('reads download=%s as %s', async (download, expected) => {
      const readFileSpy = jest.spyOn(documentsService, 'readFile').mockResolvedValue({ status: HttpStatus.OK, headers: {}, file: null });

      await controller.getFile(DOCUMENT_ID, { download }, undefined, undefined, undefined, WORKSPACE_ID, responseMock());

      expect(readFileSpy).toHaveBeenCalledWith(WORKSPACE_ID, DOCUMENT_ID, expect.objectContaining({ download: expected }));
    });

    it('lets 404 through without touching the response', async () => {
      jest.spyOn(documentsService, 'readFile').mockRejectedValue(new NotFoundException());
      const response = responseMock();
      const statusSpy = jest.spyOn(response, 'status');

      await expect(controller.getFile(DOCUMENT_ID, {}, undefined, undefined, undefined, WORKSPACE_ID, response)).rejects.toBeInstanceOf(
        NotFoundException
      );
      expect(statusSpy).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it("changes the categories of a document of the session's workspace, trimmed", async () => {
      const updateSpy = jest.spyOn(documentsService, 'update').mockResolvedValue(DOCUMENT);

      await expect(controller.update(DOCUMENT_ID, { categories: [' oven ', 'kitchen'] }, WORKSPACE_ID)).resolves.toBe(DOCUMENT);
      expect(updateSpy).toHaveBeenCalledWith(WORKSPACE_ID, DOCUMENT_ID, { categories: ['oven', 'kitchen'] });
    });

    it('lets 409 through for a document that is processing', async () => {
      jest.spyOn(documentsService, 'update').mockRejectedValue(new ConflictException());

      await expect(controller.update(DOCUMENT_ID, { categories: ['oven'] }, WORKSPACE_ID)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('delete', () => {
    it("deletes a document of the session's workspace", async () => {
      const deleteSpy = jest.spyOn(documentsService, 'delete').mockResolvedValue();

      await expect(controller.delete(DOCUMENT_ID, WORKSPACE_ID)).resolves.toBeUndefined();
      expect(deleteSpy).toHaveBeenCalledWith(WORKSPACE_ID, DOCUMENT_ID);
    });

    it('lets 409 through for a document that is processing', async () => {
      jest.spyOn(documentsService, 'delete').mockRejectedValue(new ConflictException());

      await expect(controller.delete(DOCUMENT_ID, WORKSPACE_ID)).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
