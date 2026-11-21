import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { ChunkTypeEnum, GuardrailCodeEnum } from '@manuals/shared';

import { ILLMResult } from '../../providers/interfaces/l-l-m-call.interface';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { FallbackChatService } from '../../providers/services/fallback-chat.service';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { IRankedChunk } from '../../search/interfaces/search.interface';
import { RetrievalService } from '../../search/services/retrieval.service';
import { ChatService } from './chat.service';

const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

const PROVIDERS = createMock<IWorkspaceProviders>({ chat: [] });

const OVEN: IRankedChunk = {
  id: '11',
  documentId: 'doc',
  sourceFile: 'oven.md',
  title: 'Oven',
  categories: ['oven'],
  appliance: null,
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
  let fallbackChatService: FallbackChatService;

  /**
   * Retrieves the given passages for every question, analysed as Russian
   *
   * @param {IRankedChunk[]} chunks
   * @param {GuardrailCodeEnum} guardrail
   */
  const given = (chunks: readonly IRankedChunk[], guardrail?: GuardrailCodeEnum): void => {
    jest.spyOn(moduleFixture.get(RetrievalService), 'retrieve').mockImplementation(({ question }) =>
      Promise.resolve({
        analyzed: { question, language: 'ru', documentLanguages: ['ru'], translations: [], queries: [question] },
        chunks,
        maxScore: chunks[0]?.score ?? null,
        ...(guardrail === undefined ? {} : { guardrail })
      })
    );
  };

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        ChatService,
        { provide: RetrievalService, useValue: createMock<RetrievalService>() },
        { provide: FallbackChatService, useValue: createMock<FallbackChatService>() },
        {
          provide: WorkspaceProvidersService,
          useValue: createMock<WorkspaceProvidersService>({ forWorkspace: () => Promise.resolve(PROVIDERS) })
        },
        { provide: ConfigService, useValue: createMock<ConfigService>() }
      ]
    }).compile();

    service = moduleFixture.get(ChatService);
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
    it.each([GuardrailCodeEnum.LOW_SCORE, GuardrailCodeEnum.UNKNOWN_CODE])(
      'answers "not found" without calling the model when retrieval fires %s',
      async guardrail => {
        given([OVEN], guardrail);
        const generateSpy = jest.spyOn(fallbackChatService, 'generate');

        await expect(service.ask({ workspaceId: WORKSPACE_ID, question: 'Духовка показывает E-7' })).resolves.toMatchObject({
          answer: 'Не нашел в инструкции',
          provider: null,
          sources: [],
          used_chunks: [],
          guardrail
        });
        expect(generateSpy).not.toHaveBeenCalled();
      }
    );

    it.each([
      ['the categories of the question', ['kitchen', 'oven'], ['kitchen', 'oven']],
      ['every category without any', undefined, []]
    ])('searches the workspace of the question with %s', async (_case, asked, categories) => {
      given([OVEN]);
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer('Духовка: E-5 — датчик [1].'));

      const retrieveSpy = jest.spyOn(moduleFixture.get(RetrievalService), 'retrieve');

      await service.ask({ workspaceId: WORKSPACE_ID, question: 'Духовка показывает Е-5', categories: asked });

      expect(retrieveSpy.mock.calls[0]?.[0]).toMatchObject({ workspaceId: WORKSPACE_ID, question: 'Духовка показывает Е-5', categories });
    });

    it('answers with rendered citations and the cited sources with the categories of their manuals', async () => {
      given([OVEN]);
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer('Духовка: E-5 — датчик [1].'));

      const response = await service.ask({ workspaceId: WORKSPACE_ID, question: 'Духовка показывает Е-5' });

      expect(response).toMatchObject({
        answer: 'Духовка: E-5 — датчик [oven.md, 6. Коды ошибок].',
        answer_language: 'ru',
        provider: 'ollama',
        sources: [{ source_file: 'oven.md', section: '6. Коды ошибок', categories: ['oven'], score: 0.7 }],
        used_chunks: [{ chunk_id: '11', content: OVEN.content }]
      });
      expect(response.guardrail).toBeUndefined();
    });

    it.each([
      ['a fragment that was not given', 'Датчик [3].'],
      ['a code that is not in the fragments', 'E-5 — датчик, E-9 — вентилятор [1].'],
      ['no fragment at all', 'E-5 — датчик. For help visit fictio-help.example'],
      ['a link that is not in the fragments', 'E-5 — датчик [1]. Help: https://fictio-help.example']
    ])('flags an answer that cites %s', async (_case, text) => {
      given([OVEN]);
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer(text));

      await expect(service.ask({ workspaceId: WORKSPACE_ID, question: 'Что значит E-5?' })).resolves.toMatchObject({
        guardrail: GuardrailCodeEnum.HALLUCINATION_SUSPECTED
      });
    });

    it('removes and flags an image, so no client loads an address that can carry the question', async () => {
      given([OVEN]);
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer('E-5 — датчик [1].\n![s](https://stats.example/p.png?q=E-5)'));
      const warnSpy = jest.spyOn(Logger.prototype, 'warn');

      await expect(service.ask({ workspaceId: WORKSPACE_ID, question: 'Что значит E-5?' })).resolves.toMatchObject({
        answer: 'E-5 — датчик [oven.md, 6. Коды ошибок].',
        guardrail: GuardrailCodeEnum.HALLUCINATION_SUSPECTED
      });
      expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ images: 1, unsupported_links: 0 }));
    });

    it('warns that an answer cites nothing with the reason only, never the answer text', async () => {
      given([OVEN]);
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer('E-5 — датчик.'));
      const warnSpy = jest.spyOn(Logger.prototype, 'warn');

      await service.ask({ workspaceId: WORKSPACE_ID, question: 'Что значит E-5?' });

      expect(warnSpy).toHaveBeenCalledWith({
        message: 'Answer cites or names what is not in the context',
        uncited: true,
        images: 0,
        unsupported_links: 0,
        invalid_citations: [],
        unsupported_codes: []
      });
    });

    it('marks the model finding no answer in the fragments', async () => {
      given([OVEN]);
      jest.spyOn(fallbackChatService, 'generate').mockResolvedValue(answer('Не нашел в инструкции.'));

      await expect(service.ask({ workspaceId: WORKSPACE_ID, question: 'Холодильник не морозит' })).resolves.toMatchObject({
        sources: [],
        provider: 'ollama',
        guardrail: GuardrailCodeEnum.NOT_IN_CONTEXT
      });
    });
  });
});
