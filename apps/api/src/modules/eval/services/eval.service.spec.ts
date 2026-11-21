import { createMock } from '@golevelup/ts-jest';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { ChunkTypeEnum, EvalBehaviorEnum, EvalKindEnum, GuardrailCodeEnum, IChatResponse, ISource } from '@manuals/shared';

import { ChatService } from '../../chat/services/chat.service';
import { LanguageDetectorService } from '../../language/services/language-detector.service';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { IAnalyzedQuery } from '../../search/interfaces/query.interface';
import { IRankedChunk } from '../../search/interfaces/search.interface';
import { RetrievalService } from '../../search/services/retrieval.service';
import { IEvalCase } from '../interfaces/eval.interface';
import { EvalService } from './eval.service';

const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

const CONFIG: Record<string, unknown> = { EMBEDDING_QUERY_INSTRUCTION: 'Given a question…', CHAT_REASONING_EFFORT: 'low', TOP_K: 5 };

const PROVIDERS = {
  embedding: { provider: 'openai', model: 'text-embedding-3-large', dims: 1536 },
  chat: [{ provider: 'openai', model: 'gpt-5-nano' }],
  scoreThreshold: 0.3,
  duplicateSimilarity: 0.97
} as unknown as IWorkspaceProviders;

/**
 * Ranked chunk of a file and section
 */
const chunk = (sourceFile: string, section: string, score: number): IRankedChunk =>
  ({ id: '1', documentId: 'd1', sourceFile, section, pageFrom: 3, language: 'en', score, chunkType: ChunkTypeEnum.TEXT }) as IRankedChunk;

/**
 * Source of an answer
 */
const source = (overrides: Partial<ISource> = {}): ISource => ({
  document_id: 'd1',
  source_file: 'oven.md',
  page: null,
  section: '6. Error codes',
  categories: ['oven'],
  appliance: null,
  language: 'en',
  score: 0.7,
  ...overrides
});

/**
 * Case asking about E-5 in English, expecting an answer from section 6 of oven.md that names E-5
 */
const evalCase = (overrides: Partial<IEvalCase> = {}): IEvalCase => ({
  id: 'f01',
  kind: EvalKindEnum.ANSWERABLE,
  question: 'What does E-5 mean?',
  language: 'en',
  categories: ['oven'],
  expected: {
    behavior: EvalBehaviorEnum.ANSWER,
    relevant: [{ source: 'oven.md', section: '6.' }],
    mustContain: ['E-5'],
    mustNotContain: ['E-7']
  },
  ...overrides
});

/**
 * Answer of the chat with overrides
 */
const answer = (overrides: Partial<IChatResponse> = {}): IChatResponse => ({
  answer: 'E-5 is the temperature sensor [oven.md, 6. Error codes].',
  answer_language: 'en',
  sources: [source()],
  used_chunks: [],
  provider: 'openai',
  ...overrides
});

describe('EvalService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: EvalService;
  let retrievalService: RetrievalService;
  let chatService: ChatService;
  let languageDetectorService: LanguageDetectorService;
  let configService: ConfigService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        EvalService,
        { provide: RetrievalService, useValue: createMock<RetrievalService>() },
        { provide: ChatService, useValue: createMock<ChatService>() },
        { provide: LanguageDetectorService, useValue: createMock<LanguageDetectorService>() },
        {
          provide: WorkspaceProvidersService,
          useValue: createMock<WorkspaceProvidersService>({ forWorkspace: () => Promise.resolve(PROVIDERS) })
        },
        { provide: ConfigService, useValue: createMock<ConfigService>() }
      ]
    }).compile();

    service = moduleFixture.get(EvalService);
    retrievalService = moduleFixture.get(RetrievalService);
    chatService = moduleFixture.get(ChatService);
    languageDetectorService = moduleFixture.get(LanguageDetectorService);
    configService = moduleFixture.get(ConfigService);
    jest.spyOn(configService, 'get').mockImplementation((key: string) => CONFIG[key]);
    jest.spyOn(retrievalService, 'find').mockResolvedValue({
      analyzed: { language: 'en' } as IAnalyzedQuery,
      chunks: [chunk('hob.md', '1. Safety', 0.6), chunk('oven.md', '6. Error codes', 0.55)],
      maxScore: 0.6
    });
    jest.spyOn(chatService, 'ask').mockResolvedValue(answer());
    jest.spyOn(languageDetectorService, 'rank').mockReturnValue([{ language: 'en', score: 0.9 }]);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('describeConfig', () => {
    it('describes the models and settings a run uses, to be saved with its results', async () => {
      await expect(service.describeConfig(WORKSPACE_ID)).resolves.toEqual({
        embedding: 'openai/text-embedding-3-large@1536',
        queryInstruction: true,
        chat: ['openai/gpt-5-nano'],
        reasoningEffort: 'low',
        scoreThreshold: 0.3,
        topK: 5,
        duplicateSimilarity: 0.97
      });
    });

    it('says when queries are embedded without an instruction', async () => {
      jest
        .spyOn(configService, 'get')
        .mockImplementation((key: string) => (key === 'EMBEDDING_QUERY_INSTRUCTION' ? undefined : CONFIG[key]));

      await expect(service.describeConfig(WORKSPACE_ID)).resolves.toMatchObject({ queryInstruction: false });
    });
  });

  describe('evaluate, retrieval only', () => {
    it('measures the retrieval and does not ask the model', async () => {
      const askSpy = jest.spyOn(chatService, 'ask');

      const result = await service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: true });

      expect(askSpy).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        id: 'f01',
        maxScore: 0.6,
        relevantRank: 2,
        hasRelevant: true,
        questionLanguage: 'en',
        questionLanguageCorrect: true,
        behavior: null,
        passed: null,
        sources: []
      });
      expect(result.retrieved).toEqual([
        { source: 'hob.md', section: '1. Safety', page: 3, language: 'en', score: 0.6, relevant: false },
        { source: 'oven.md', section: '6. Error codes', page: 3, language: 'en', score: 0.55, relevant: true }
      ]);
    });

    it('searches the workspace and categories of the case', async () => {
      const findSpy = jest.spyOn(retrievalService, 'find');

      await service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: true });

      expect(findSpy).toHaveBeenCalledWith({
        workspaceId: WORKSPACE_ID,
        question: 'What does E-5 mean?',
        categories: ['oven'],
        providers: PROVIDERS
      });
    });

    it('marks a wrong question language and a case without relevant passages', async () => {
      jest
        .spyOn(retrievalService, 'find')
        .mockResolvedValue({ analyzed: { language: 'ru' } as IAnalyzedQuery, chunks: [], maxScore: null });

      const result = await service.evaluate(evalCase({ expected: { ...evalCase().expected, relevant: [] } }), {
        workspaceId: WORKSPACE_ID,
        retrievalOnly: true
      });

      expect(result).toMatchObject({ questionLanguageCorrect: false, hasRelevant: false, relevantRank: null, maxScore: null });
    });
  });

  describe('evaluate, with the answer', () => {
    it('passes a right answer: behavior, citations, required text, no forbidden text, the language of the question', async () => {
      const result = await service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: false });

      expect(result).toMatchObject({
        behavior: EvalBehaviorEnum.ANSWER,
        citationsCorrect: true,
        hallucination: false,
        missing: [],
        forbidden: [],
        answerLanguage: 'en',
        languageCorrect: true,
        guardrail: null,
        provider: 'openai',
        sources: ['oven.md › 6. Error codes'],
        passed: true
      });
      expect(result.latencyMs).toEqual(expect.any(Number));
    });

    it('fails an answer missing a required text', async () => {
      jest.spyOn(chatService, 'ask').mockResolvedValue(answer({ answer: 'A sensor fault [oven.md, 6. Error codes].' }));

      await expect(service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: false })).resolves.toMatchObject({
        missing: ['E-5'],
        passed: false
      });
    });

    it('counts a forbidden text as a hallucination', async () => {
      jest.spyOn(chatService, 'ask').mockResolvedValue(answer({ answer: 'E-5 and E-7 are sensors [oven.md, 6. Error codes].' }));

      await expect(service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: false })).resolves.toMatchObject({
        forbidden: ['E-7'],
        hallucination: true,
        passed: false
      });
    });

    it('counts a suspected hallucination of the guardrail', async () => {
      jest.spyOn(chatService, 'ask').mockResolvedValue(answer({ guardrail: GuardrailCodeEnum.HALLUCINATION_SUSPECTED }));

      await expect(service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: false })).resolves.toMatchObject({
        hallucination: true,
        guardrail: GuardrailCodeEnum.HALLUCINATION_SUSPECTED,
        passed: false
      });
    });

    it('fails a right answer cited from another manual', async () => {
      jest.spyOn(chatService, 'ask').mockResolvedValue(answer({ sources: [source({ source_file: 'hob.pdf', page: 4, section: null })] }));

      await expect(service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: false })).resolves.toMatchObject({
        citationsCorrect: false,
        sources: ['hob.pdf p. 4'],
        passed: false
      });
    });

    it('fails an answer in another language than the question', async () => {
      jest.spyOn(languageDetectorService, 'rank').mockReturnValue([{ language: 'de', score: 0.9 }]);

      await expect(service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: false })).resolves.toMatchObject({
        answerLanguage: 'de',
        languageCorrect: false,
        passed: false
      });
    });

    it('takes the language of a fixed "not found" from the response, not from its text', async () => {
      const rankSpy = jest.spyOn(languageDetectorService, 'rank');

      jest
        .spyOn(chatService, 'ask')
        .mockResolvedValue(
          answer({ answer: 'Not found in the manual', answer_language: 'he', guardrail: GuardrailCodeEnum.LOW_SCORE, sources: [] })
        );

      const result = await service.evaluate(
        evalCase({ language: 'he', expected: { ...evalCase().expected, behavior: EvalBehaviorEnum.NOT_FOUND, mustContain: [] } }),
        {
          workspaceId: WORKSPACE_ID,
          retrievalOnly: false
        }
      );

      expect(rankSpy).not.toHaveBeenCalled();
      expect(result).toMatchObject({ behavior: EvalBehaviorEnum.NOT_FOUND, answerLanguage: 'he', citationsCorrect: null, passed: true });
    });

    it('names a source of a format without pages and without a section by a dash', async () => {
      jest.spyOn(chatService, 'ask').mockResolvedValue(answer({ sources: [source({ section: null })] }));

      await expect(service.evaluate(evalCase(), { workspaceId: WORKSPACE_ID, retrievalOnly: false })).resolves.toMatchObject({
        sources: ['oven.md › —']
      });
    });
  });
});
