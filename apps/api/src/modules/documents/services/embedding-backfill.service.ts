import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

import { DocumentStatusEnum } from '@manuals/shared';

import { DEFAULT_WORKSPACE_ID } from '../../../constants';
import { DocumentRepository } from '../../ingestion/repositories/document.repository';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { DocumentsService } from './documents.service';

/**
 * Brings the manuals of every workspace up to its embedding model when the API starts. The model of a workspace can
 * change without any request of its user — the default model of a provider is replaced by a release — and the vectors
 * of the old model are not searched with the new one, so such manuals would silently stop being found
 */
@Injectable()
export class EmbeddingBackfillService implements OnApplicationBootstrap {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(EmbeddingBackfillService.name);

  /**
   * @param {DocumentsService} documentsService
   * @param {WorkspaceProvidersService} workspaceProvidersService
   * @param {DocumentRepository} documentRepository
   * @param {ModelRepository} modelRepository
   */
  constructor(
    private readonly documentsService: DocumentsService,
    private readonly workspaceProvidersService: WorkspaceProvidersService,
    private readonly documentRepository: DocumentRepository,
    private readonly modelRepository: ModelRepository
  ) {}

  /**
   * Starts the check without waiting for it: the API must come up even when the queue is unreachable
   *
   * @returns {void}
   */
  onApplicationBootstrap(): void {
    void this.processSafely();
  }

  /**
   * Queues the manuals of every workspace whose ready manuals lack vectors of its embedding model. Safe to repeat and
   * to run in several API instances: a manual already queued is not queued twice, and a workspace with every vector
   * in place costs one query. The workspace of the CLI tools is left alone: its manuals are ingested from the disk
   * and have no stored file to read again
   *
   * @throws {Error} If the database or the queue fails
   *
   * @returns {Promise<number>} Manuals queued
   */
  async processStaleWorkspaces(): Promise<number> {
    const workspaceIds = await this.documentRepository.findWorkspaceIdsByStatus(DocumentStatusEnum.READY);
    let queued = 0;
    let workspaces = 0;

    for (const workspaceId of workspaceIds) {
      if (workspaceId !== DEFAULT_WORKSPACE_ID && (await this.isStale(workspaceId))) {
        queued += await this.documentsService.reindex(workspaceId);
        workspaces += 1;
      }
    }

    if (queued > 0) {
      this.logger.log({ message: 'Manuals without vectors of the current embedding model queued', workspaces, documents: queued });
    }

    return queued;
  }

  /**
   * Runs the check and reports its failure instead of throwing: nothing awaits it
   *
   * @returns {Promise<void>}
   */
  private async processSafely(): Promise<void> {
    try {
      await this.processStaleWorkspaces();
    } catch (error) {
      this.logger.error(
        `Manuals could not be checked against the embedding models: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined
      );
    }
  }

  /**
   * Whether ready manuals of the workspace lack vectors of its embedding model. A workspace that has no providers —
   * no API key and no server fallback, or a key that cannot be decrypted — has nothing to embed with and is skipped
   *
   * @param {string} workspaceId
   *
   * @returns {Promise<boolean>}
   */
  private async isStale(workspaceId: string): Promise<boolean> {
    let embedding;

    try {
      ({ embedding } = await this.workspaceProvidersService.forWorkspace(workspaceId));
    } catch (error) {
      this.logger.debug({
        message: 'Workspace without providers skipped',
        workspace_id: workspaceId,
        reason: error instanceof Error ? error.message : String(error)
      });

      return false;
    }

    const modelId = await this.modelRepository.findEmbeddingModelId(embedding.provider, embedding.model, embedding.dims);

    return modelId === null || (await this.documentRepository.countUnembedded(workspaceId, modelId)) > 0;
  }
}
