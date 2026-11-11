import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { ChunkTypeEnum, DocumentFormatEnum, IngestOutcomeEnum } from '@manuals/shared';

import {
  INGEST_DOCUMENT_LANGUAGE_MIN_LEADER_SHARE,
  INGEST_DOCUMENT_LANGUAGE_MIN_LETTERS,
  INGEST_FORMAT_BY_EXTENSION
} from '../../../constants';
import { sha256 } from '../../../helpers/hash.helper';
import { countTokens } from '../../../helpers/token.helper';
import { EnvType } from '../../config/helpers/env.helper';
import { LanguageDetectorService } from '../../language/services/language-detector.service';
import { ProviderKeyRejectedError } from '../../providers/errors/provider-key-rejected.error';
import type { IEmbeddingProvider } from '../../providers/interfaces/embedding-provider.interface';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { chunkBlocks } from '../helpers/chunker.helper';
import { markdownToBlocks, plainTextToBlocks } from '../helpers/structure.helper';
import { cleanPages } from '../helpers/text-cleaner.helper';
import { IChunkDraft, IChunkingOptions } from '../interfaces/chunk.interface';
import { IStoredChunk } from '../interfaces/document-storage.interface';
import { IIngestReport, IIngestRequest } from '../interfaces/ingest.interface';
import { IParsedDocument } from '../interfaces/parsed-document.interface';
import { ITextBlock } from '../interfaces/text-block.interface';
import { DocumentRepository } from '../repositories/document.repository';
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
}

/**
 * Ingestion pipeline of one file: parse → clean → structure → detect languages → chunk → embed → store.
 * Shared by the CLI and, later, by the upload worker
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
   * @param {DocumentRepository} documentRepository
   * @param {ModelRepository} modelRepository
   * @param {WorkspaceProvidersService} workspaceProvidersService
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly pdfParserService: PDFParserService,
    private readonly markdownParserService: MarkdownParserService,
    private readonly languageDetectorService: LanguageDetectorService,
    private readonly documentRepository: DocumentRepository,
    private readonly modelRepository: ModelRepository,
    private readonly workspaceProvidersService: WorkspaceProvidersService,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Ingests one file; never throws — a failure is reported with the FAILED outcome
   *
   * @param {IIngestRequest} request
   *
   * @returns {Promise<IIngestReport>}
   */
  async ingest(request: IIngestRequest): Promise<IIngestReport> {
    const startedAt = performance.now();
    const sourceFile = path.basename(request.filePath);

    try {
      return await this.ingestFile(request, sourceFile, startedAt);
    } catch (error) {
      if (error instanceof ProviderKeyRejectedError || error instanceof HttpException) {
        const note = error instanceof ProviderKeyRejectedError ? error.userMessage : error.message;

        this.logger.log({
          message: 'File not ingested: the workspace has to fix its API key',
          source_file: sourceFile,
          reason: error.message
        });

        return this.report(sourceFile, IngestOutcomeEnum.FAILED, [], startedAt, { note });
      }

      const message = error instanceof Error ? error.message : String(error);

      this.logger.error(`${sourceFile}: ${message}`, error instanceof Error ? error.stack : undefined);

      return this.report(sourceFile, IngestOutcomeEnum.FAILED, [], startedAt, { note: message });
    }
  }

  /**
   * The pipeline; unchanged and duplicate files are recognised before parsing
   *
   * @param {IIngestRequest} request
   * @param {string} sourceFile
   * @param {number} startedAt
   *
   * @throws {Error} If the file cannot be parsed, has no category, or yields no text
   *
   * @returns {Promise<IIngestReport>}
   */
  private async ingestFile(request: IIngestRequest, sourceFile: string, startedAt: number): Promise<IIngestReport> {
    const content = request.content ?? (await readFile(request.filePath));
    const fileHash = sha256(content);
    const target = request.dryRun ? null : await this.embeddingTarget(request.workspaceId);
    const duplicate = target === null ? null : await this.documentRepository.findDuplicate(request.workspaceId, fileHash, sourceFile);

    if (duplicate !== null) {
      return this.report(sourceFile, IngestOutcomeEnum.DUPLICATE, [], startedAt, { note: `same content as ${duplicate.source_file}` });
    }

    const parsed = await this.parse(content, sourceFile);
    const category = request.category ?? parsed.metadata.category;

    if (!category) {
      throw new Error('category is unknown: pass --category or set "category" in the frontmatter');
    }

    const title = request.title ?? parsed.metadata.title ?? path.parse(sourceFile).name;
    const drafts = chunkBlocks(this.selectLanguages(this.toBlocks(parsed), request.languages), this.chunkingOptions(), countTokens);

    if (drafts.length === 0) {
      throw new Error('no text to index: a scanned PDF, or the language filter excluded everything');
    }

    if (target === null) {
      return this.report(sourceFile, IngestOutcomeEnum.DRY_RUN, drafts, startedAt, { withDrafts: true });
    }

    const inputs = drafts.map(draft => this.embeddingInput(`${title} (${category})`, draft));
    const hashes = inputs.map(input => sha256(input));

    if (!request.force && (await this.isUnchanged(request, sourceFile, fileHash, target.modelId, hashes))) {
      return this.report(sourceFile, IngestOutcomeEnum.UNCHANGED, drafts, startedAt, { note: 'same chunks already embedded' });
    }

    const { chunks, embedded, reused } = await this.embed(request, sourceFile, target, drafts, inputs);

    await this.documentRepository.replace({
      workspaceId: request.workspaceId,
      sourceFile,
      title,
      category,
      languages: [...new Set(drafts.flatMap(draft => (draft.language === null ? [] : [draft.language])))],
      fileHash,
      pageCount: parsed.pageCount,
      modelId: target.modelId,
      chunks
    });

    const report = this.report(sourceFile, IngestOutcomeEnum.INGESTED, drafts, startedAt, { embedded, reused });

    this.logger.log(`${sourceFile}: ${report.chunks} chunks (${embedded} embedded, ${reused} reused) in ${report.durationMs} ms`);

    return report;
  }

  /**
   * Whether the stored version is the same file chunked into the same chunks, every one embedded by the active model.
   * Comparing the chunks, not only the file, catches a changed language filter, category, title or chunking settings
   *
   * @param {IIngestRequest} request
   * @param {string} sourceFile
   * @param {string} fileHash
   * @param {number} modelId
   * @param {string[]} hashes
   *
   * @returns {Promise<boolean>}
   */
  private async isUnchanged(
    request: IIngestRequest,
    sourceFile: string,
    fileHash: string,
    modelId: number,
    hashes: readonly string[]
  ): Promise<boolean> {
    const state = await this.documentRepository.findState(request.workspaceId, sourceFile, modelId);

    return (
      state !== null &&
      state.file_hash === fileHash &&
      state.embedded_count === state.chunk_count &&
      state.content_hashes.length === hashes.length &&
      state.content_hashes.every((hash, index) => hash === hashes[index])
    );
  }

  /**
   * Parses the file by its extension
   *
   * @param {Buffer} content
   * @param {string} sourceFile
   *
   * @throws {Error} If the extension is not supported
   *
   * @returns {Promise<IParsedDocument>}
   */
  private async parse(content: Buffer, sourceFile: string): Promise<IParsedDocument> {
    const format = INGEST_FORMAT_BY_EXTENSION[path.extname(sourceFile).toLowerCase()];

    if (format === DocumentFormatEnum.PDF) {
      return this.pdfParserService.parse(content, sourceFile);
    }

    if (format === DocumentFormatEnum.MARKDOWN) {
      return this.markdownParserService.parse(content);
    }

    throw new Error(`unsupported file type; supported: ${Object.keys(INGEST_FORMAT_BY_EXTENSION).join(', ')}`);
  }

  /**
   * Structural blocks of a parsed document with their languages. Detection on a single block is noisy for close
   * languages (Bulgarian paragraphs read as Russian, a short Russian line as Ukrainian), so every contiguous run of
   * blocks of one section gets one language: the letter-weighted vote of its blocks. Multilingual manuals repeat their
   * sections per language, which makes the section the right unit
   *
   * @param {IParsedDocument} parsed
   *
   * @returns {ITextBlock[]}
   */
  private toBlocks(parsed: IParsedDocument): ITextBlock[] {
    const blocks =
      parsed.format === DocumentFormatEnum.PDF
        ? plainTextToBlocks(cleanPages(parsed.pages), parsed.outline)
        : markdownToBlocks(parsed.pages[0]?.text ?? '');
    const letters = blocks.map(block => this.letterCount(block.text));
    const raw = blocks.map(block => this.languageDetectorService.detect(block.text));
    const documentLanguages = this.documentLanguages(raw, letters);
    const detected = raw.map(language =>
      language !== null && (documentLanguages.size === 0 || documentLanguages.has(language)) ? language : null
    );
    const voted = this.voteBySectionRun(blocks, detected, letters);
    const fallback = this.mostCommon(detected);

    return blocks.map((block, index) => ({ ...block, language: voted[index] ?? fallback }));
  }

  /**
   * Languages the document is written in: the languages of blocks long enough to trust, each with a meaningful share
   * of the letters of the most used one. A block in another language that does not reach that share (an English caption
   * in a Romanian-Ukrainian manual) loses its language and takes the one of its section
   *
   * @param {(string | null)[]} raw Language detected for each block
   * @param {number[]} letters Letters of each block
   *
   * @returns {ReadonlySet<string>}
   */
  private documentLanguages(raw: readonly (string | null)[], letters: readonly number[]): ReadonlySet<string> {
    const lettersByLanguage = new Map<string, number>();

    raw.forEach((language, index) => {
      const count = letters[index] ?? 0;

      if (language !== null && count >= INGEST_DOCUMENT_LANGUAGE_MIN_LETTERS) {
        lettersByLanguage.set(language, (lettersByLanguage.get(language) ?? 0) + count);
      }
    });

    const leaderLetters = Math.max(0, ...lettersByLanguage.values());

    return new Set(
      [...lettersByLanguage]
        .filter(([, count]) => count >= leaderLetters * INGEST_DOCUMENT_LANGUAGE_MIN_LEADER_SHARE)
        .map(([language]) => language)
    );
  }

  /**
   * One language per contiguous run of blocks with the same section: the language with the most letters in the run.
   * A run with too little text to trust (a heading over pictures, the contents heading of the next language) takes the
   * language of the next trusted run — a heading introduces what follows — or of the previous one at the end
   *
   * @param {ITextBlock[]} blocks
   * @param {(string | null)[]} detected
   * @param {number[]} letters
   *
   * @returns {(string | null)[]}
   */
  private voteBySectionRun(
    blocks: readonly ITextBlock[],
    detected: readonly (string | null)[],
    letters: readonly number[]
  ): (string | null)[] {
    const runs: { start: number; end: number; language: string | null }[] = [];

    for (let start = 0; start < blocks.length;) {
      let end = start;

      while (end + 1 < blocks.length && blocks[end + 1]?.section === blocks[start]?.section) {
        end++;
      }

      const votes = new Map<string, number>();

      for (let index = start; index <= end; index++) {
        const language = detected[index];

        if (language) {
          votes.set(language, (votes.get(language) ?? 0) + Math.max(letters[index] ?? 0, 1));
        }
      }

      const [leader, leaderLetters = 0] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [];

      runs.push({ start, end, language: leader !== undefined && leaderLetters >= INGEST_DOCUMENT_LANGUAGE_MIN_LETTERS ? leader : null });
      start = end + 1;
    }

    const languages: (string | null)[] = [];

    runs.forEach((run, position) => {
      const next = runs.slice(position + 1).find(candidate => candidate.language !== null)?.language;
      const previous = runs.slice(0, position).findLast(candidate => candidate.language !== null)?.language;
      const language = run.language ?? next ?? previous ?? null;

      for (let index = run.start; index <= run.end; index++) {
        languages.push(language);
      }
    });

    return languages;
  }

  /**
   * Number of letters in a text
   *
   * @param {string} text
   *
   * @returns {number}
   */
  private letterCount(text: string): number {
    return text.match(/\p{L}/gu)?.length ?? 0;
  }

  /**
   * Most frequent non-null value
   *
   * @param {(string | null)[]} values
   *
   * @returns {string | null}
   */
  private mostCommon(values: readonly (string | null)[]): string | null {
    const counts = new Map<string, number>();

    for (const value of values) {
      if (value !== null) {
        counts.set(value, (counts.get(value) ?? 0) + 1);
      }
    }

    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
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
    const { embedding } = await this.workspaceProvidersService.forWorkspace(workspaceId);
    const modelId = await this.modelRepository.ensureEmbeddingModel(embedding.provider, embedding.model, embedding.dims);

    return { modelId, provider: embedding };
  }

  /**
   * Embeds the chunks, reusing the embeddings of unchanged chunks of the stored version
   *
   * @param {IIngestRequest} request
   * @param {string} sourceFile
   * @param {IEmbeddingTarget} target
   * @param {IChunkDraft[]} drafts
   * @param {string[]} inputs Embedding input of every draft
   *
   * @returns {Promise<{ chunks: IStoredChunk[]; embedded: number; reused: number }>}
   */
  private async embed(
    request: IIngestRequest,
    sourceFile: string,
    target: IEmbeddingTarget,
    drafts: readonly IChunkDraft[],
    inputs: readonly string[]
  ): Promise<{ chunks: IStoredChunk[]; embedded: number; reused: number }> {
    const hashes = inputs.map(input => sha256(input));
    const cache = request.force
      ? new Map<string, number[]>()
      : await this.documentRepository.readEmbeddingCache(request.workspaceId, sourceFile, target.modelId);
    const missing = hashes.flatMap((hash, index) => (cache.has(hash) ? [] : [index]));
    const fresh = await target.provider.embedDocuments(missing.map(index => inputs[index] as string));

    missing.forEach((draftIndex, position) => cache.set(hashes[draftIndex] as string, fresh[position] as number[]));

    return {
      chunks: drafts.map((draft, index) => ({
        ...draft,
        contentHash: hashes[index] as string,
        embedding: cache.get(hashes[index] as string) as number[]
      })),
      embedded: missing.length,
      reused: drafts.length - missing.length
    };
  }

  /**
   * Text sent to the embedding model: a short context header (document, section) and the chunk.
   * The header lets a chunk that only says "press Stop for 5 s" still match "how to reset the oven"
   *
   * @param {string} documentLabel
   * @param {IChunkDraft} draft
   *
   * @returns {string}
   */
  private embeddingInput(documentLabel: string, draft: IChunkDraft): string {
    return `Document: ${documentLabel}\nSection: ${draft.section ?? '—'}\n\n${draft.content}`;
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
      languages: [...new Set(drafts.flatMap(draft => (draft.language === null ? [] : [draft.language])))],
      embedded: extras.embedded ?? 0,
      reused: extras.reused ?? 0,
      durationMs: Math.round(performance.now() - startedAt),
      note: extras.note,
      drafts: extras.withDrafts ? drafts : undefined
    };
  }
}
