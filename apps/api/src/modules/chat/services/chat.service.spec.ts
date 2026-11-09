import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { ChunkTypeEnum, GuardrailCodeEnum } from '@manuals/shared';

import { ILLMResult } from '../../providers/interfaces/l-l-m-call.interface';
import { FallbackChatService } from '../../providers/services/fallback-chat.service';
import { IRankedChunk, ISearchResult } from '../../search/interfaces/search.interface';
import { QueryAnalyzerService } from '../../search/services/query-analyzer.service';
import { SearchService } from '../../search/services/search.service';
import { ChatService } from './chat.service';

const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

const OVEN: IRankedChunk = {
  id: '11',
  documentId: 'doc',
  sourceFile: 'oven.md',
  title: 'Oven',
  category: 'oven',
  content: '| E-5 | Датчик температуры |',
  language: 'ru',
  pageFrom: null,
  pageTo: null,
  section: '6. Коды ошибок',
  chunkType: ChunkTypeEnum.TABLE,
  score: 0.7,
  rrfScore: 0.03,
  duplicateIds: []
};

/**
 * Model answer
 */
const answer = (text: string): ILLMResult => ({
  text,
  provider: 'ollama',
  model: 'qwen',
  usage: { inputTokens: 1, cachedInputTokens: 0, outputTokens: 1 },
  latencyMs: 1,
  truncated: false
});

describe('ChatService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: ChatService;
  let searchService: SearchService;
  let fallbackChatService: FallbackChatService;

  /**
   * Analyses every question as Russian and returns the given search result
   */
  const given = (result: ISearchResult): void => {
    jest
      .spyOn(moduleFixture.get(QueryAnalyzerService), 'analyze')
      .mockImplementation(({ question }) =>
        Promise.resolve({ question, language: 'ru', documentLanguages: ['ru'], translations: [], queries: [question] })
      );
    jest.spyOn(searchService, 'search').mockResolvedValue(result);
  };

  beforeEach(async () => {
    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'SCORE_THRESHOLD' ? 0.5 : undefined));

    moduleFixture = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: QueryAnalyzerService, useValue: createMock<QueryAnalyzerService>() },
        { provide: SearchService, useValue: createMock<SearchService>() },
        { provide: FallbackChatService, useValue: createMock<FallbackChatService>() },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    service = moduleFixture.get(ChatService);
    searchService = moduleFixture.get(SearchService);
    fallbackChatService = moduleFixture.get(FallbackChatService);
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('ask()', () => {
    it.each([
      [
        'below the similarity threshold',
        { chunks: [OVEN], maxScore: 0.49, candidateCount: 1 },
        'Как долететь до Луны?',
        GuardrailCodeEnum.LOW_SCORE
      ],
      ['with nothing found', { chunks: [], maxScore: null, candidateCount: 0 }, 'Вопрос', GuardrailCodeEnum.LOW_SCORE],
      [
        'for a code no fragment has',
        { chunks: [OVEN], maxScore: 0.7, candidateCount: 1 },
        'Духовка показывает E-7',
        GuardrailCodeEnum.UNKNOWN_CODE
      ]
    ])('answers "not found" without calling the model %s', async (_case, result, question, guardrail) => {
      given(result);
      const generateSpy = jest.spyOn(fallbackChatService, 'generate');

      await expect(service.ask({ workspaceId: WORKSPACE_ID, question })).resolves.toMatchObject({
        answer: 'Не нашел в инструкции',
        provider: null,
        sources: [],
        guardrail
      });
      expect(generateSpy).not.toHaveBeenCalled();
    });

    it('answers with rendered citations, the cited sources and the category', async () => {
      given({ chunks: [OVEN], maxScore: 0.7, candidateCount: 1 });
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer('Духовка: E-5 — датчик [1].'));

      const response = await service.ask({ workspaceId: WORKSPACE_ID, question: 'Духовка показывает Е-5' });

      expect(response).toMatchObject({
        answer: 'Духовка: E-5 — датчик [oven.md, 6. Коды ошибок].',
        answer_language: 'ru',
        category: 'oven',
        provider: 'ollama',
        sources: [{ source_file: 'oven.md', section: '6. Коды ошибок', score: 0.7 }],
        used_chunks: [{ chunk_id: '11', content: OVEN.content }]
      });
      expect(response.guardrail).toBeUndefined();
    });

    it.each([
      ['a fragment that was not given', 'Датчик [3].'],
      ['a code that is not in the fragments', 'E-5 — датчик, E-9 — вентилятор [1].']
    ])('flags an answer that cites %s', async (_case, text) => {
      given({ chunks: [OVEN], maxScore: 0.7, candidateCount: 1 });
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer(text));

      await expect(service.ask({ workspaceId: WORKSPACE_ID, question: 'Что значит E-5?' })).resolves.toMatchObject({
        guardrail: GuardrailCodeEnum.HALLUCINATION_SUSPECTED
      });
    });

    it('marks the model finding no answer in the fragments', async () => {
      given({ chunks: [OVEN], maxScore: 0.7, candidateCount: 1 });
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer('Не нашел в инструкции.'));

      await expect(service.ask({ workspaceId: WORKSPACE_ID, question: 'Холодильник не морозит' })).resolves.toMatchObject({
        sources: [],
        provider: 'ollama',
        guardrail: GuardrailCodeEnum.NOT_IN_CONTEXT
      });
    });
  });
});
