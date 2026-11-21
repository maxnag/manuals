import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import path from 'node:path';

import { ChunkTypeEnum, DocumentFormatEnum, DocumentStatusEnum, IngestOutcomeEnum } from '@manuals/shared';

import { INGEST_FORMAT_BY_EXTENSION } from '../../../constants';
import { parseDocumentCategories } from '../../../helpers/category.helper';
import { sha256 } from '../../../helpers/hash.helper';
import { countTokens } from '../../../helpers/token.helper';
import { EnvType } from '../../config/helpers/env.helper';
import { LanguageDetectorService } from '../../language/services/language-detector.service';
import { ProviderKeyRejectedError } from '../../providers/errors/provider-key-rejected.error';
import type { IChatProvider } from '../../providers/interfaces/chat-provider.interface';
import type { IEmbeddingProvider } from '../../providers/interfaces/embedding-provider.interface';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { IngestionRejectedError } from '../errors/ingestion-rejected.error';
import { assignBlockLanguages } from '../helpers/block-language.helper';
import { chunkBlocks } from '../helpers/chunker.helper';
import { markdownToBlocks, plainTextToBlocks } from '../helpers/structure.helper';
import { cleanPages } from '../helpers/text-cleaner.helper';
import { IChunkDraft, IChunkingOptions } from '../interfaces/chunk.interface';
import { IDocumentState, IStoredChunk } from '../interfaces/document-storage.interface';
import { IIngestReport, IIngestRequest } from '../interfaces/ingest.interface';
import { IParsedDocument } from '../interfaces/parsed-document.interface';
import { ITextBlock } from '../interfaces/text-block.interface';
import { DocumentRepository } from '../repositories/document.repository';
import { ApplianceClassifierService } from './appliance-classifier.service';
import { MarkdownParserService } from './markdown-parser.service';
import { PDFParserService } from './p-d-f-parser.service';

/**
 * Optional fields of a report
 */
interface IReportExtras {
  /**
   * Chunks embedded by the model in this run
   *
   * @var {number}
   */
  readonly embedded?: number;

  /**
   * Chunks whose stored embeddings were reused
   *
   * @var {number}
   */
  readonly reused?: number;

  /**
   * Why the file was skipped or failed
   *
   * @var {string}
   */
  readonly note?: string;

  /**
   * Whether the report carries the chunk drafts (dry run)
   *
   * @var {boolean}
   */
  readonly withDrafts?: boolean;
}

/**
 * Embedding model a file is embedded with, and its registered id
 */
interface IEmbeddingTarget {
  /**
   * Id of the model in the catalog
   *
   * @var {number}
   */
  readonly modelId: number;

  /**
   * Embedding provider of the workspace
   *
   * @var {IEmbeddingProvider}
   */
  readonly provider: IEmbeddingProvider;

  /**
   * Chat chain of the workspace, which names the kind of product
   *
   * @var {IChatProvider[]}
   */
  readonly chat: readonly IChatProvider[];
}

/**
 * A parsed file and its structural blocks, still without languages
 */
interface IStructuredDocument {
  /**
   * What the parser read
   *
   * @var {IParsedDocument}
   */
  readonly parsed: IParsedDocument;

  /**
   * Headings, paragraphs and tables in reading order
   *
   * @var {ITextBlock[]}
   */
  readonly blocks: readonly ITextBlock[];
}

/**
 * A file turned into chunks, before anything is embedded or stored
 */
interface IChunkedDocument {
  /**
   * Title of the document
   *
   * @var {string}
   */
  readonly title: string;

  /**
   * Categories of the document in the order the user gave them
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * Number of pages; null for formats without pages
   *
   * @var {number | null}
   */
  readonly pageCount: number | null;

  /**
   * The chunks
   *
   * @var {IChunkDraft[]}
   */
  readonly drafts: readonly IChunkDraft[];
}

/**
 * A chunk with the exact text the model embeds for it
 */
interface IChunkInput {
  /**
   * The chunk
   *
   * @var {IChunkDraft}
   */
  readonly draft: IChunkDraft;

  /**
   * Text sent to the embedding model: context header + content
   *
   * @var {string}
   */
  readonly input: string;

  /**
   * sha256 of the input; the identity of the chunk across versions of the document
   *
   * @var {string}
   */
  readonly contentHash: string;
}

/**
 * Ingestion pipeline of one file: parse → clean → structure → detect languages → chunk → embed → store.
 * Shared by the CLI and the upload worker
 */
@Injectable()
export class IngestionService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(IngestionService.name);

  /**
   * @param {PDFParserService} pdfParserService
   * @param {MarkdownParserService} markdownParserService
   * @param {LanguageDetectorService} languageDetectorService
   * @param {ApplianceClassifierService} applianceClassifierService
   * @param {DocumentRepository} documentRepository
   * @param {ModelRepository} modelRepository
   * @param {WorkspaceProvidersService} workspaceProvidersService
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly pdfParserService: PDFParserService,
    private readonly markdownParserService: MarkdownParserService,
    private readonly languageDetectorService: LanguageDetectorService,
    private readonly applianceClassifierService: ApplianceClassifierService,
    private readonly documentRepository: DocumentRepository,
    private readonly modelRepository: ModelRepository,
    private readonly workspaceProvidersService: WorkspaceProvidersService,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Ingests one file. What the user has to fix — the file, the request, the API key — is reported with the FAILED
   * outcome and a note for the user; a failure of the database or of the embedding provider is thrown, so that
   * the caller can retry
   *
   * @param {IIngestRequest} request
   *
   * @throws {Error} If the database or the embedding provider fails
   *
   * @returns {Promise<IIngestReport>}
   */
  async ingest(request: IIngestRequest): Promise<IIngestReport> {
    const startedAt = performance.now();

    try {
      return await this.ingestFile(request, startedAt);
    } catch (error) {
      const note = this.rejectionNote(error);

      if (note === null) {
        throw error;
      }

      this.logger.log({
        message: 'File not ingested',
        source_file: request.sourceFile,
        reason: error instanceof Error ? error.message : note
      });

      return this.report(request.sourceFile, IngestOutcomeEnum.FAILED, [], startedAt, { note });
    }
  }

  /**
   * What to tell the user when the failure is theirs to fix; null for a failure of the system.
   * A refused key gets the words written for the user, not the provider's status line
   *
   * @param {unknown} error
   *
   * @returns {string | null}
   */
  private rejectionNote(error: unknown): string | null {
    if (error instanceof ProviderKeyRejectedError) {
      return error.userMessage;
    }

    if (error instanceof IngestionRejectedError) {
      return error.message;
    }

    if (error instanceof HttpException) {
      const status: HttpStatus = error.getStatus();

      return status < HttpStatus.INTERNAL_SERVER_ERROR ? error.message : null;
    }

    return null;
  }

  /**
   * The pipeline; a dry run stops after chunking, duplicate files are recognized before parsing and unchanged ones
   * before embedding
   *
   * @param {IIngestRequest} request
   * @param {number} startedAt
   *
   * @throws {IngestionRejectedError} If the file cannot be parsed, has no valid categories, or yields no text
   * @throws {Error} If the database or the embedding provider fails
   *
   * @returns {Promise<IIngestReport>}
   */
  private async ingestFile(request: IIngestRequest, startedAt: number): Promise<IIngestReport> {
    const { sourceFile, workspaceId } = request;

    if (request.dryRun) {
      const { drafts } = await this.chunk(request);

      return this.report(sourceFile, IngestOutcomeEnum.DRY_RUN, drafts, startedAt, { withDrafts: true });
    }

    const fileHash = sha256(request.content);
    const target = await this.embeddingTarget(workspaceId);
    const duplicate = await this.documentRepository.findDuplicate(workspaceId, fileHash, sourceFile);

    if (duplicate !== null) {
      return this.report(sourceFile, IngestOutcomeEnum.DUPLICATE, [], startedAt, { note: `same content as ${duplicate.source_file}` });
    }

    const document = await this.chunk(request);
    const { drafts } = document;
    const state = request.force ? null : await this.documentRepository.findState(workspaceId, sourceFile, target.modelId);
    const appliance = await this.applianceOf(document, state, fileHash, target.chat);
    const inputs = this.embeddingInputs(document, appliance);

    if (state !== null && this.isSameVersion(state, fileHash, inputs)) {
      if (state.status !== DocumentStatusEnum.READY) {
        await this.documentRepository.updateStatus(workspaceId, state.id, DocumentStatusEnum.READY);
      }

      if (state.appliance !== appliance) {
        await this.documentRepository.updateAppliance(workspaceId, state.id, appliance);
      }

      await this.documentRepository.replaceCategories(workspaceId, state.id, document.categories);

      return this.report(sourceFile, IngestOutcomeEnum.UNCHANGED, drafts, startedAt, { note: 'same chunks already embedded' });
    }

    const { chunks, embedded, reused } = await this.embed(request, target, inputs);

    await this.documentRepository.replace({
      workspaceId,
      sourceFile,
      title: document.title,
      categories: document.categories,
      appliance,
      languages: this.languagesOf(drafts),
      fileHash,
      pageCount: document.pageCount,
      modelId: target.modelId,
      chunks
    });

    const report = this.report(sourceFile, IngestOutcomeEnum.INGESTED, drafts, startedAt, { embedded, reused });

    this.logger.log(`${sourceFile}: ${report.chunks} chunks (${embedded} embedded, ${reused} reused) in ${report.durationMs} ms`);

    return report;
  }

  /**
   * Parses the file and splits it into chunks of one language each
   *
   * @param {IIngestRequest} request
   *
   * @throws {IngestionRejectedError} If the file cannot be parsed, has no valid categories, or yields no text
   *
   * @returns {Promise<IChunkedDocument>}
   */
  private async chunk(request: IIngestRequest): Promise<IChunkedDocument> {
    const { parsed, blocks } = await this.parse(request.content, request.sourceFile);
    const categories = this.validCategories(request.categories?.length ? request.categories : (parsed.metadata.categories ?? []));

    const localized = assignBlockLanguages(blocks, text => this.languageDetectorService.detect(text));
    const drafts = chunkBlocks(this.selectLanguages(localized, request.languages), this.chunkingOptions(), countTokens);

    if (drafts.length === 0) {
      throw new IngestionRejectedError('no text to index: a scanned PDF, or the language filter excluded everything');
    }

    return {
      title: request.title ?? parsed.metadata.title ?? path.parse(request.sourceFile).name,
      categories,
      pageCount: parsed.pageCount,
      drafts
    };
  }

  /**
   * Categories of the manual, checked by the rules of the API: the command line and the frontmatter are not validated
   * on the way in, an upload already is
   *
   * @param {readonly string[]} categories
   *
   * @throws {IngestionRejectedError} If there is none, too many, or a name breaks the rules
   *
   * @returns {string[]}
   */
  private validCategories(categories: readonly string[]): string[] {
    if (categories.length === 0) {
      throw new IngestionRejectedError('categories are unknown: give them, or declare "categories" in the frontmatter of the file');
    }

    try {
      return parseDocumentCategories(categories);
    } catch (error) {
      throw new IngestionRejectedError(`categories are invalid: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error
      });
    }
  }

  /**
   * Whether the stored version is the same file chunked into the same chunks, every one embedded by the active model.
   * Comparing the chunks, not only the file, catches a changed language filter, category, title or chunking settings
   *
   * @param {IDocumentState} state
   * @param {string} fileHash
   * @param {IChunkInput[]} inputs
   *
   * @returns {boolean}
   */
  private isSameVersion(state: IDocumentState, fileHash: string, inputs: readonly IChunkInput[]): boolean {
    return (
      state.file_hash === fileHash &&
      state.embedded_count === state.chunk_count &&
      state.content_hashes.length === inputs.length &&
      state.content_hashes.every((hash, index) => hash === inputs[index]?.contentHash)
    );
  }

  /**
   * Parses the file by its extension and splits the text into structural blocks
   *
   * @param {Buffer} content
   * @param {string} sourceFile
   *
   * @throws {IngestionRejectedError} If the extension is not supported or the parser cannot read the file
   *
   * @returns {Promise<IStructuredDocument>}
   */
  private async parse(content: Buffer, sourceFile: string): Promise<IStructuredDocument> {
    const format = INGEST_FORMAT_BY_EXTENSION[path.extname(sourceFile).toLowerCase()];

    if (format === undefined) {
      throw new IngestionRejectedError(`unsupported file type; supported: ${Object.keys(INGEST_FORMAT_BY_EXTENSION).join(', ')}`);
    }

    const isPDF = format === DocumentFormatEnum.PDF;
    let parsed: IParsedDocument;

    try {
      parsed = isPDF ? await this.pdfParserService.parse(content, sourceFile) : this.markdownParserService.parse(content);
    } catch (error) {
      throw new IngestionRejectedError(`the file cannot be read: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error
      });
    }

    return {
      parsed,
      blocks: isPDF ? plainTextToBlocks(cleanPages(parsed.pages), parsed.outline) : markdownToBlocks(parsed.pages[0]?.text ?? '')
    };
  }

  /**
   * Keeps only the requested languages
   *
   * @param {ITextBlock[]} blocks
   * @param {string[]} languages
   *
   * @returns {ITextBlock[]}
   */
  private selectLanguages(blocks: readonly ITextBlock[], languages?: readonly string[]): readonly ITextBlock[] {
    if (!languages || languages.length === 0) {
      return blocks;
    }

    return blocks.filter(block => block.language !== null && languages.includes(block.language));
  }

  /**
   * Embedding model of the workspace, registered in the catalog
   *
   * @param {string} workspaceId
   *
   * @throws {ConflictException} If the workspace has no API key and may not use the providers of the server
   *
   * @returns {Promise<IEmbeddingTarget>}
   */
  private async embeddingTarget(workspaceId: string): Promise<IEmbeddingTarget> {
    const { embedding, chat } = await this.workspaceProvidersService.forWorkspace(workspaceId);
    const modelId = await this.modelRepository.ensureEmbeddingModel(embedding.provider, embedding.model, embedding.dims);

    return { modelId, provider: embedding, chat };
  }

  /**
   * Embeds the chunks, reusing the embeddings of unchanged chunks of the stored version
   *
   * @param {IIngestRequest} request
   * @param {IEmbeddingTarget} target
   * @param {IChunkInput[]} inputs
   *
   * @throws {ProviderKeyRejectedError} If the provider refuses the API key
   * @throws {Error} If the embedding provider or the database fails
   *
   * @returns {Promise<{ chunks: IStoredChunk[]; embedded: number; reused: number }>}
   */
  private async embed(
    request: IIngestRequest,
    target: IEmbeddingTarget,
    inputs: readonly IChunkInput[]
  ): Promise<{ chunks: IStoredChunk[]; embedded: number; reused: number }> {
    const cache = request.force
      ? new Map<string, number[]>()
      : await this.documentRepository.readEmbeddingCache(request.workspaceId, request.sourceFile, target.modelId);
    const missing = inputs.filter(({ contentHash }) => !cache.has(contentHash));
    const fresh = await target.provider.embedDocuments(missing.map(({ input }) => input));

    missing.forEach(({ contentHash }, position) => cache.set(contentHash, fresh[position] as number[]));

    return {
      chunks: inputs.map(({ draft, contentHash }) => ({ ...draft, contentHash, embedding: cache.get(contentHash) as number[] })),
      embedded: missing.length,
      reused: inputs.length - missing.length
    };
  }

  /**
   * Kind of product of the document: the one named for this very file when it was indexed before, so indexing it
   * again (another embedding model, a retry) changes no hash; otherwise named by the chat model now
   *
   * @param {IChunkedDocument} document
   * @param {IDocumentState | null} state
   * @param {string} fileHash
   * @param {IChatProvider[]} chatProviders
   *
   * @returns {Promise<string | null>}
   */
  private async applianceOf(
    document: IChunkedDocument,
    state: IDocumentState | null,
    fileHash: string,
    chatProviders: readonly IChatProvider[]
  ): Promise<string | null> {
    if (state !== null && state.file_hash === fileHash && state.appliance !== null) {
      return state.appliance;
    }

    return this.applianceClassifierService.classify(document.title, document.drafts.map(draft => draft.content).join('\n'), chatProviders);
  }

  /**
   * Text sent to the embedding model for every chunk: a short context header (document, kind of product, section) and
   * the chunk. The header lets a chunk that only says "press Stop for 5 s" still match "how to reset the oven", even
   * when the title is only a model code. The categories of the user never go in: they only filter, and a tag shared
   * by many manuals would pull them closer together and blur them in the search
   *
   * @param {IChunkedDocument} document
   * @param {string | null} appliance
   *
   * @returns {IChunkInput[]}
   */
  private embeddingInputs(document: IChunkedDocument, appliance: string | null): IChunkInput[] {
    const subject = appliance === null ? document.title : `${document.title} (${appliance})`;

    return document.drafts.map(draft => {
      const input = `Document: ${subject}\nSection: ${draft.section ?? '—'}\n\n${draft.content}`;

      return { draft, input, contentHash: sha256(input) };
    });
  }

  /**
   * Chunk size limits from the configuration
   *
   * @returns {IChunkingOptions}
   */
  private chunkingOptions(): IChunkingOptions {
    return {
      maxTokens: this.configService.get('CHUNK_MAX_TOKENS', { infer: true }),
      overlapTokens: this.configService.get('CHUNK_OVERLAP_TOKENS', { infer: true }),
      sectionMinTokens: this.configService.get('CHUNK_SECTION_MIN_TOKENS', { infer: true }),
      minTokens: this.configService.get('CHUNK_MIN_TOKENS', { infer: true })
    };
  }

  /**
   * Languages of the chunks, in order of appearance
   *
   * @param {IChunkDraft[]} drafts
   *
   * @returns {string[]}
   */
  private languagesOf(drafts: readonly IChunkDraft[]): string[] {
    return [...new Set(drafts.flatMap(draft => (draft.language === null ? [] : [draft.language])))];
  }

  /**
   * Builds the report of one file
   *
   * @param {string} sourceFile
   * @param {IngestOutcomeEnum} outcome
   * @param {IChunkDraft[]} drafts
   * @param {number} startedAt
   * @param {IReportExtras} extras
   *
   * @returns {IIngestReport}
   */
  private report(
    sourceFile: string,
    outcome: IngestOutcomeEnum,
    drafts: readonly IChunkDraft[],
    startedAt: number,
    extras: IReportExtras = {}
  ): IIngestReport {
    const tokens = drafts.map(draft => draft.tokenCount);

    return {
      sourceFile,
      outcome,
      chunks: drafts.length,
      tableChunks: drafts.filter(draft => draft.type === ChunkTypeEnum.TABLE).length,
      tokens: {
        min: tokens.length > 0 ? Math.min(...tokens) : 0,
        avg: tokens.length > 0 ? Math.round(tokens.reduce((sum, value) => sum + value, 0) / tokens.length) : 0,
        max: tokens.length > 0 ? Math.max(...tokens) : 0
      },
      languages: this.languagesOf(drafts),
      embedded: extras.embedded ?? 0,
      reused: extras.reused ?? 0,
      durationMs: Math.round(performance.now() - startedAt),
      note: extras.note,
      drafts: extras.withDrafts ? drafts : undefined
    };
  }
}
