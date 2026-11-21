import { createMock } from '@golevelup/ts-jest';
import { ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { APIErrorCodeEnum, ChunkTypeEnum, DocumentStatusEnum, IngestOutcomeEnum } from '@manuals/shared';

import { sha256 } from '../../../helpers/hash.helper';
import { LanguageDetectorService } from '../../language/services/language-detector.service';
import { ProviderKeyRejectedError } from '../../providers/errors/provider-key-rejected.error';
import { IEmbeddingProvider } from '../../providers/interfaces/embedding-provider.interface';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { IDocumentReplacement, IDocumentState } from '../interfaces/document-storage.interface';
import { DocumentRepository } from '../repositories/document.repository';
import { ApplianceClassifierService } from './appliance-classifier.service';
import { IngestionService } from './ingestion.service';
import { MarkdownParserService } from './markdown-parser.service';
import { PDFParserService } from './p-d-f-parser.service';

const REPOSITORY_ROOT = path.resolve(__dirname, '../../../../../..');
const OVEN = path.join(REPOSITORY_ROOT, 'fixtures/manuals/oven-fictio-ko60.md');
const OVEN_CHUNKS = 7;
const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';
const MODEL_ID = 1;

const config: Record<string, unknown> = {
  CHUNK_MAX_TOKENS: 800,
  CHUNK_OVERLAP_TOKENS: 100,
  CHUNK_SECTION_MIN_TOKENS: 200,
  CHUNK_MIN_TOKENS: 32
};

describe('IngestionService (unit)', () => {
  let moduleFixture: TestingModule;
  let ingestionService: IngestionService;
  let markdownParserService: MarkdownParserService;
  let documentRepository: DocumentRepository;
  let modelRepository: ModelRepository;
  let embeddingProvider: IEmbeddingProvider;
  let embedSpy: jest.SpiedFunction<IEmbeddingProvider['embedDocuments']>;
  let replaceSpy: jest.SpiedFunction<DocumentRepository['replace']>;
  let classifySpy: jest.SpiedFunction<ApplianceClassifierService['classify']>;

  const ingest = (overrides: Partial<Parameters<IngestionService['ingest']>[0]> = {}) =>
    ingestionService.ingest({ sourceFile: path.basename(OVEN), content: readFileSync(OVEN), workspaceId: WORKSPACE_ID, ...overrides });

  const lastReplacement = (): IDocumentReplacement => replaceSpy.mock.calls.at(-1)?.[0] as IDocumentReplacement;

  const storeOven = async (overrides: Partial<IDocumentState> = {}): Promise<void> => {
    await ingest();

    const hashes = lastReplacement().chunks.map(chunk => chunk.contentHash);

    replaceSpy.mockClear();
    embedSpy.mockClear();
    jest.spyOn(documentRepository, 'readEmbeddingCache').mockClear();
    jest.spyOn(documentRepository, 'findState').mockResolvedValue({
      id: 'document-id',
      file_hash: sha256(readFileSync(OVEN)),
      status: DocumentStatusEnum.READY,
      appliance: 'oven',
      chunk_count: hashes.length,
      embedded_count: hashes.length,
      content_hashes: hashes,
      ...overrides
    });
  };

  beforeEach(async () => {
    const configService = createMock<ConfigService>();
    const languageDetectorService = createMock<LanguageDetectorService>();

    documentRepository = createMock<DocumentRepository>();
    modelRepository = createMock<ModelRepository>();
    embeddingProvider = createMock<IEmbeddingProvider>({ provider: 'ollama', model: 'qwen3-embedding:8b', dims: 3 });

    jest.spyOn(configService, 'get').mockImplementation((key: string) => config[key]);
    jest.spyOn(languageDetectorService, 'detect').mockReturnValue('ru');
    jest.spyOn(modelRepository, 'ensureEmbeddingModel').mockResolvedValue(MODEL_ID);
    jest.spyOn(documentRepository, 'findDuplicate').mockResolvedValue(null);
    jest.spyOn(documentRepository, 'findState').mockResolvedValue(null);
    jest.spyOn(documentRepository, 'readEmbeddingCache').mockResolvedValue(new Map());
    replaceSpy = jest.spyOn(documentRepository, 'replace').mockResolvedValue('document-id');
    embedSpy = jest
      .spyOn(embeddingProvider, 'embedDocuments')
      .mockImplementation(texts => Promise.resolve(texts.map((_, index) => [index, 0, 0])));
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    const applianceClassifierService = createMock<ApplianceClassifierService>();

    classifySpy = jest.spyOn(applianceClassifierService, 'classify').mockResolvedValue('oven');

    moduleFixture = await Test.createTestingModule({
      providers: [
        IngestionService,
        MarkdownParserService,
        { provide: PDFParserService, useValue: createMock<PDFParserService>() },
        { provide: LanguageDetectorService, useValue: languageDetectorService },
        { provide: ApplianceClassifierService, useValue: applianceClassifierService },
        { provide: DocumentRepository, useValue: documentRepository },
        { provide: ModelRepository, useValue: modelRepository },
        {
          provide: WorkspaceProvidersService,
          useValue: createMock<WorkspaceProvidersService>({
            forWorkspace: () => Promise.resolve(createMock<IWorkspaceProviders>({ embedding: embeddingProvider }))
          })
        },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    ingestionService = moduleFixture.get<IngestionService>(IngestionService);
    markdownParserService = moduleFixture.get<MarkdownParserService>(MarkdownParserService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(ingestionService).toBeDefined();
  });

  describe('dry run', () => {
    it('chunks the file without touching the database or the model', async () => {
      const report = await ingest({ dryRun: true });

      expect(report).toMatchObject({
        sourceFile: 'oven-fictio-ko60.md',
        outcome: IngestOutcomeEnum.DRY_RUN,
        chunks: OVEN_CHUNKS,
        tableChunks: 3,
        languages: ['ru']
      });
      expect(report.drafts).toHaveLength(OVEN_CHUNKS);
      expect(modelRepository.ensureEmbeddingModel).not.toHaveBeenCalled();
      expect(embedSpy).not.toHaveBeenCalled();
      expect(replaceSpy).not.toHaveBeenCalled();
    });
  });

  describe('skipping', () => {
    it('reports a duplicate without parsing when another file has the same content', async () => {
      const parseSpy = jest.spyOn(markdownParserService, 'parse');

      jest.spyOn(documentRepository, 'findDuplicate').mockResolvedValue({ source_file: 'oven-copy.md' });

      const report = await ingest();

      expect(report).toMatchObject({ outcome: IngestOutcomeEnum.DUPLICATE, note: 'same content as oven-copy.md' });
      expect(parseSpy).not.toHaveBeenCalled();
      expect(replaceSpy).not.toHaveBeenCalled();
    });

    it('reports an unchanged file whose chunks are the same and all embedded by the active model', async () => {
      await storeOven();

      const report = await ingest();

      expect(report.outcome).toBe(IngestOutcomeEnum.UNCHANGED);
      expect(embedSpy).not.toHaveBeenCalled();
      expect(replaceSpy).not.toHaveBeenCalled();
    });

    it('marks an unchanged document ready when its status says otherwise, e.g. while the upload worker processes it', async () => {
      const statusSpy = jest.spyOn(documentRepository, 'updateStatus');

      await storeOven({ status: DocumentStatusEnum.PROCESSING });

      const report = await ingest();

      expect(report.outcome).toBe(IngestOutcomeEnum.UNCHANGED);
      expect(statusSpy.mock.calls).toEqual([[WORKSPACE_ID, 'document-id', DocumentStatusEnum.READY]]);
      expect(replaceSpy).not.toHaveBeenCalled();
    });

    it('re-ingests the same file when the active model has not embedded every chunk', async () => {
      await storeOven({ embedded_count: 0 });

      await expect(ingest()).resolves.toMatchObject({ outcome: IngestOutcomeEnum.INGESTED });
    });

    it('re-ingests the same file when the request changes the embedded text, e.g. another title', async () => {
      await storeOven();

      await expect(ingest({ title: 'Духовка' })).resolves.toMatchObject({
        outcome: IngestOutcomeEnum.INGESTED,
        embedded: OVEN_CHUNKS
      });
    });

    it('takes new categories of an unchanged file without embedding anything: categories never reach the embedded text', async () => {
      await storeOven();

      const categoriesSpy = jest.spyOn(documentRepository, 'replaceCategories');

      await expect(ingest({ categories: ['kitchen', 'oven'] })).resolves.toMatchObject({
        outcome: IngestOutcomeEnum.UNCHANGED,
        embedded: 0
      });
      expect(categoriesSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'document-id', ['kitchen', 'oven']);
      expect(embedSpy).not.toHaveBeenCalled();
    });

    it('stores the kind of product named now for an unchanged file, so the next indexing asks no model', async () => {
      await storeOven({ appliance: null });

      const applianceSpy = jest.spyOn(documentRepository, 'updateAppliance');

      await expect(ingest()).resolves.toMatchObject({ outcome: IngestOutcomeEnum.UNCHANGED });
      expect(applianceSpy).toHaveBeenCalledWith(WORKSPACE_ID, 'document-id', 'oven');
    });

    it('leaves the stored kind of product alone when it is the same', async () => {
      await storeOven();

      const applianceSpy = jest.spyOn(documentRepository, 'updateAppliance');

      await ingest();

      expect(applianceSpy).not.toHaveBeenCalled();
    });

    it('reuses the kind of product named for the same file, so indexing it again calls no model', async () => {
      await storeOven({ embedded_count: 0 });
      classifySpy.mockClear();

      await expect(ingest()).resolves.toMatchObject({ outcome: IngestOutcomeEnum.INGESTED });
      expect(classifySpy).not.toHaveBeenCalled();
      expect(lastReplacement().appliance).toBe('oven');
    });

    it.each([
      ['a new version of the file', { file_hash: 'older-file' }],
      ['a file whose kind was not named before', { appliance: null }]
    ])('names the kind of product again for %s', async (_case, state) => {
      await storeOven({ ...state, embedded_count: 0 });
      classifySpy.mockClear().mockResolvedValue('stove');

      await ingest();

      expect(classifySpy).toHaveBeenCalledTimes(1);
      expect(lastReplacement().appliance).toBe('stove');
      expect(embedSpy.mock.calls[0]?.[0].every(input => input.startsWith('Document: Духовой шкаф Fictio KO-60 (stove)\n'))).toBe(true);
    });

    it('re-embeds everything with force, ignoring the stored state and the cache', async () => {
      await storeOven();

      const report = await ingest({ force: true });

      expect(report).toMatchObject({ outcome: IngestOutcomeEnum.INGESTED, embedded: OVEN_CHUNKS, reused: 0 });
      expect(documentRepository.readEmbeddingCache).not.toHaveBeenCalled();
    });
  });

  describe('ingestion', () => {
    it('embeds every chunk with a context header and replaces the stored document', async () => {
      const report = await ingest();
      const inputs = embedSpy.mock.calls[0]?.[0] ?? [];
      const replacement = lastReplacement();

      expect(report).toMatchObject({ outcome: IngestOutcomeEnum.INGESTED, chunks: OVEN_CHUNKS, embedded: OVEN_CHUNKS, reused: 0 });
      expect(inputs).toHaveLength(OVEN_CHUNKS);
      expect(inputs.every(input => input.startsWith('Document: Духовой шкаф Fictio KO-60 (oven)\nSection: '))).toBe(true);
      expect(replacement).toMatchObject({
        workspaceId: WORKSPACE_ID,
        sourceFile: 'oven-fictio-ko60.md',
        title: 'Духовой шкаф Fictio KO-60',
        categories: ['oven', 'kitchen'],
        appliance: 'oven',
        languages: ['ru'],
        fileHash: sha256(readFileSync(OVEN)),
        pageCount: null,
        modelId: MODEL_ID
      });
      expect(replacement.chunks.map(chunk => chunk.contentHash)).toEqual(inputs.map(input => sha256(input)));
      expect(replacement.chunks.find(chunk => chunk.section === '6. Коды ошибок')?.type).toBe(ChunkTypeEnum.TABLE);
    });

    it('names the kind of product from the title and the text with the chat chain of the workspace, and puts it in the header instead of the categories', async () => {
      await ingest({ categories: ['kitchen', 'всякое'] });

      const [title, text, chat] = classifySpy.mock.calls[0] ?? [];

      expect(title).toBe('Духовой шкаф Fictio KO-60');
      expect(text).toContain('Коды ошибок');
      expect(chat).toBeDefined();
      expect(
        (embedSpy.mock.calls[0]?.[0] ?? []).every(input => input.startsWith('Document: Духовой шкаф Fictio KO-60 (oven)\nSection: '))
      ).toBe(true);
      expect(lastReplacement()).toMatchObject({ categories: ['kitchen', 'всякое'], appliance: 'oven' });
    });

    it('embeds without a kind of product when none is named', async () => {
      classifySpy.mockResolvedValue(null);

      await ingest();

      expect((embedSpy.mock.calls[0]?.[0] ?? []).every(input => input.startsWith('Document: Духовой шкаф Fictio KO-60\nSection: '))).toBe(
        true
      );
      expect(lastReplacement().appliance).toBeNull();
    });

    it('reuses stored embeddings of unchanged chunks and embeds only the rest', async () => {
      await ingest();

      const firstInput = embedSpy.mock.calls[0]?.[0][0] as string;
      const cachedVector = [9, 9, 9];

      jest.spyOn(documentRepository, 'readEmbeddingCache').mockResolvedValue(new Map([[sha256(firstInput), cachedVector]]));

      const report = await ingest();

      expect(report).toMatchObject({ embedded: OVEN_CHUNKS - 1, reused: 1 });
      expect(embedSpy.mock.calls[1]?.[0]).not.toContain(firstInput);
      expect(lastReplacement().chunks[0]?.embedding).toEqual(cachedVector);
    });

    it('gives a whole section one language, so a misdetected short heading does not split it', async () => {
      const languageDetectorService = moduleFixture.get<LanguageDetectorService>(LanguageDetectorService);

      jest.spyOn(languageDetectorService, 'detect').mockImplementation(text => (text === '6. Коды ошибок' ? 'bg' : 'ru'));

      const report = await ingest({ dryRun: true });

      expect(report.languages).toEqual(['ru']);
      expect(report.drafts?.find(draft => draft.section === '6. Коды ошибок')?.content.startsWith('6. Коды ошибок')).toBe(true);
    });

    it('lets the request override the categories of the frontmatter', async () => {
      await ingest({ categories: ['stove'], title: 'Kitchen stove' });

      expect(lastReplacement()).toMatchObject({ categories: ['stove'], title: 'Kitchen stove' });
    });

    it('trims the categories of the request', async () => {
      await ingest({ categories: [' stove ', 'kitchen '] });

      expect(lastReplacement()).toMatchObject({ categories: ['stove', 'kitchen'] });
    });

    it('takes the categories of the frontmatter when the request gives an empty list', async () => {
      await ingest({ categories: [] });

      expect(lastReplacement()).toMatchObject({ categories: ['oven', 'kitchen'] });
    });
  });

  describe('failures', () => {
    it.each([
      ['an unsupported file type', path.join(REPOSITORY_ROOT, 'package.json'), /unsupported file type/],
      ['a file without categories', path.join(REPOSITORY_ROOT, 'fixtures/README.md'), /categories are unknown/]
    ])('reports %s as FAILED instead of throwing', async (_case, filePath, note) => {
      const report = await ingest({ sourceFile: path.basename(filePath), content: readFileSync(filePath) });

      expect(report.outcome).toBe(IngestOutcomeEnum.FAILED);
      expect(report.note).toMatch(note);
      expect(replaceSpy).not.toHaveBeenCalled();
    });

    it.each([
      ['six categories', ['a', 'b', 'c', 'd', 'e', 'f'], /^categories are invalid: Too big: expected array to have <=5 items$/],
      ['a category with the separator', ['oven', 'kitchen, oven'], /^categories are invalid: category 2: must not contain ","$/],
      ['an empty category', ['oven', ' '], /^categories are invalid: category 2: Too small/]
    ])('reports %s of the request as FAILED without storing anything', async (_case, categories, note) => {
      const report = await ingest({ categories });

      expect(report.outcome).toBe(IngestOutcomeEnum.FAILED);
      expect(report.note).toMatch(note);
      expect(replaceSpy).not.toHaveBeenCalled();
    });

    it('fails when the language filter leaves nothing to index', async () => {
      const report = await ingest({ languages: ['de'] });

      expect(report.outcome).toBe(IngestOutcomeEnum.FAILED);
      expect(report.note).toMatch(/no text to index/);
    });

    it('throws without storing anything when the embedding model is unavailable, so that the caller can retry', async () => {
      embedSpy.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:11434'));

      await expect(ingest()).rejects.toThrow(/ECONNREFUSED/);
      expect(replaceSpy).not.toHaveBeenCalled();
    });

    it('fails with what the user should do, logged as a refusal and not as an error, when the provider refuses the key', async () => {
      const rejection = new ProviderKeyRejectedError(APIErrorCodeEnum.PROVIDER_QUOTA_EXCEEDED, 'openai', 'text-embedding-3-small', 429);
      const errorSpy = jest.spyOn(Logger.prototype, 'error');

      embedSpy.mockRejectedValue(rejection);

      const report = await ingest();

      expect(report).toMatchObject({ outcome: IngestOutcomeEnum.FAILED, note: rejection.userMessage });
      expect(errorSpy).not.toHaveBeenCalled();
      expect(replaceSpy).not.toHaveBeenCalled();
    });

    it('fails with the reason when the workspace has no key and may not use the server', async () => {
      jest
        .spyOn(moduleFixture.get(WorkspaceProvidersService), 'forWorkspace')
        .mockRejectedValue(new ConflictException('Add your API key in the settings to upload manuals and ask questions'));

      const report = await ingest();

      expect(report).toMatchObject({ outcome: IngestOutcomeEnum.FAILED, note: expect.stringContaining('Add your API key') as unknown });
      expect(replaceSpy).not.toHaveBeenCalled();
    });
  });
});
