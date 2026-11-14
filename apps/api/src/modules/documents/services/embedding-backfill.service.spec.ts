import { createMock } from '@golevelup/ts-jest';
import { ConflictException, Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { DocumentStatusEnum } from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID } from '../../../constants';
import { DocumentRepository } from '../../ingestion/repositories/document.repository';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { DocumentsService } from './documents.service';
import { EmbeddingBackfillService } from './embedding-backfill.service';

const STALE_WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const CURRENT_WORKSPACE_ID = '2c9d4e1a-6b7f-4a3c-8e5d-1f0a9b8c7d6e';
const MODEL_ID = 15;

/**
 * Providers of a workspace that embeds with the given model
 */
const providersWith = (model: string): IWorkspaceProviders =>
  createMock<IWorkspaceProviders>({ embedding: { provider: 'openai', model, dims: 1536 } });

/**
 * Lets the work started without awaiting it finish
 */
const settle = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

describe('EmbeddingBackfillService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: EmbeddingBackfillService;
  let documentsService: DocumentsService;
  let workspaceProvidersService: WorkspaceProvidersService;
  let documentRepository: DocumentRepository;
  let modelRepository: ModelRepository;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        EmbeddingBackfillService,
        { provide: DocumentsService, useValue: createMock<DocumentsService>() },
        { provide: WorkspaceProvidersService, useValue: createMock<WorkspaceProvidersService>() },
        { provide: DocumentRepository, useValue: createMock<DocumentRepository>() },
        { provide: ModelRepository, useValue: createMock<ModelRepository>() }
      ]
    }).compile();

    service = moduleFixture.get(EmbeddingBackfillService);
    documentsService = moduleFixture.get(DocumentsService);
    workspaceProvidersService = moduleFixture.get(WorkspaceProvidersService);
    documentRepository = moduleFixture.get(DocumentRepository);
    modelRepository = moduleFixture.get(ModelRepository);
    jest.spyOn(workspaceProvidersService, 'forWorkspace').mockResolvedValue(providersWith('text-embedding-3-large'));
    jest.spyOn(modelRepository, 'findEmbeddingModelId').mockResolvedValue(MODEL_ID);
    jest.spyOn(documentRepository, 'countUnembedded').mockResolvedValue(0);
    jest.spyOn(documentsService, 'reindex').mockResolvedValue(0);
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('processStaleWorkspaces()', () => {
    it('reindexes only the workspaces whose ready manuals lack vectors of their model', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([STALE_WORKSPACE_ID, CURRENT_WORKSPACE_ID]);
      jest
        .spyOn(documentRepository, 'countUnembedded')
        .mockImplementation(workspaceId => Promise.resolve(workspaceId === STALE_WORKSPACE_ID ? 2 : 0));
      const reindexSpy = jest.spyOn(documentsService, 'reindex').mockResolvedValue(2);

      await expect(service.processStaleWorkspaces()).resolves.toBe(2);

      expect(documentRepository.findWorkspaceIdsByStatus).toHaveBeenCalledWith(DocumentStatusEnum.READY);
      expect(documentRepository.countUnembedded).toHaveBeenCalledWith(STALE_WORKSPACE_ID, MODEL_ID);
      expect(reindexSpy).toHaveBeenCalledTimes(1);
      expect(reindexSpy).toHaveBeenCalledWith(STALE_WORKSPACE_ID);
    });

    it('looks up the model a workspace embeds with, not a fixed one', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([STALE_WORKSPACE_ID]);
      const findModelSpy = jest.spyOn(modelRepository, 'findEmbeddingModelId');

      await service.processStaleWorkspaces();

      expect(findModelSpy).toHaveBeenCalledWith('openai', 'text-embedding-3-large', 1536);
    });

    it('reindexes a workspace whose model has never embedded anything', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([STALE_WORKSPACE_ID]);
      jest.spyOn(modelRepository, 'findEmbeddingModelId').mockResolvedValue(null);
      const countSpy = jest.spyOn(documentRepository, 'countUnembedded');
      const reindexSpy = jest.spyOn(documentsService, 'reindex').mockResolvedValue(3);

      await expect(service.processStaleWorkspaces()).resolves.toBe(3);

      expect(countSpy).not.toHaveBeenCalled();
      expect(reindexSpy).toHaveBeenCalledWith(STALE_WORKSPACE_ID);
    });

    it('queues nothing and logs nothing when every manual has the vectors of its model', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([STALE_WORKSPACE_ID, CURRENT_WORKSPACE_ID]);
      const reindexSpy = jest.spyOn(documentsService, 'reindex');
      const logSpy = jest.spyOn(Logger.prototype, 'log');

      await expect(service.processStaleWorkspaces()).resolves.toBe(0);

      expect(reindexSpy).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
    });

    it('logs once how many manuals and workspaces were queued', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([STALE_WORKSPACE_ID, CURRENT_WORKSPACE_ID]);
      jest.spyOn(documentRepository, 'countUnembedded').mockResolvedValue(1);
      jest.spyOn(documentsService, 'reindex').mockResolvedValue(2);
      const logSpy = jest.spyOn(Logger.prototype, 'log');

      await expect(service.processStaleWorkspaces()).resolves.toBe(4);

      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).toHaveBeenCalledWith(expect.objectContaining({ workspaces: 2, documents: 4 }));
    });

    it('leaves the workspace of the CLI tools alone: its manuals have no stored file', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([DEFAULT_WORKSPACE_ID]);
      jest.spyOn(documentRepository, 'countUnembedded').mockResolvedValue(5);
      const providersSpy = jest.spyOn(workspaceProvidersService, 'forWorkspace');
      const reindexSpy = jest.spyOn(documentsService, 'reindex');

      await expect(service.processStaleWorkspaces()).resolves.toBe(0);

      expect(providersSpy).not.toHaveBeenCalled();
      expect(reindexSpy).not.toHaveBeenCalled();
    });

    it('skips a workspace without providers and still processes the others', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([CURRENT_WORKSPACE_ID, STALE_WORKSPACE_ID]);
      jest
        .spyOn(workspaceProvidersService, 'forWorkspace')
        .mockImplementation(workspaceId =>
          workspaceId === CURRENT_WORKSPACE_ID
            ? Promise.reject(new ConflictException('Add your API key'))
            : Promise.resolve(providersWith('text-embedding-3-large'))
        );
      jest.spyOn(documentRepository, 'countUnembedded').mockResolvedValue(1);
      const reindexSpy = jest.spyOn(documentsService, 'reindex').mockResolvedValue(1);

      await expect(service.processStaleWorkspaces()).resolves.toBe(1);

      expect(reindexSpy).toHaveBeenCalledTimes(1);
      expect(reindexSpy).toHaveBeenCalledWith(STALE_WORKSPACE_ID);
    });

    it('fails when the queue fails: the caller decides what to do', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([STALE_WORKSPACE_ID]);
      jest.spyOn(documentRepository, 'countUnembedded').mockResolvedValue(1);
      jest.spyOn(documentsService, 'reindex').mockRejectedValue(new Error('Connection is closed'));

      await expect(service.processStaleWorkspaces()).rejects.toThrow('Connection is closed');
    });
  });

  describe('onApplicationBootstrap()', () => {
    it('starts the check without waiting for it', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockResolvedValue([STALE_WORKSPACE_ID]);
      jest.spyOn(documentRepository, 'countUnembedded').mockResolvedValue(1);
      const reindexSpy = jest.spyOn(documentsService, 'reindex').mockResolvedValue(1);

      expect(service.onApplicationBootstrap()).toBeUndefined();
      await settle();

      expect(reindexSpy).toHaveBeenCalledWith(STALE_WORKSPACE_ID);
    });

    it('logs a failed check as an error instead of throwing, so the API still starts', async () => {
      jest.spyOn(documentRepository, 'findWorkspaceIdsByStatus').mockRejectedValue(new Error('connection refused'));
      const errorSpy = jest.spyOn(Logger.prototype, 'error');

      expect(() => service.onApplicationBootstrap()).not.toThrow();
      await settle();

      expect(errorSpy).toHaveBeenCalledWith(
        'Manuals could not be checked against the embedding models: connection refused',
        expect.stringContaining('Error: connection refused')
      );
    });
  });
});
