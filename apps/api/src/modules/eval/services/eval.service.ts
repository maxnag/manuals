import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { GuardrailCodeEnum, IChatResponse, ISource } from '@manuals/shared';

import { CHAT_PROVIDER_CHAIN, EMBEDDING_PROVIDER } from '../../../constants';
import { ChatService } from '../../chat/services/chat.service';
import { EnvType } from '../../config/helpers/env.helper';
import { LanguageDetectorService } from '../../language/services/language-detector.service';
import { IChatProvider } from '../../providers/interfaces/chat-provider.interface';
import type { IEmbeddingProvider } from '../../providers/interfaces/embedding-provider.interface';
import { QueryAnalyzerService } from '../../search/services/query-analyzer.service';
import { SearchService } from '../../search/services/search.service';
import {
  checkCitations,
  classifyBehavior,
  filterFragments,
  findRelevantRank,
  isNotFoundGuardrail,
  stripCitations
} from '../helpers/eval-metrics.helper';
import { IEvalCase, IEvalCaseResult, IEvalConfig, IEvalOptions } from '../interfaces/eval.interface';

/**
 * Runs eval questions through the same analysis, search and chat services the API uses
 * and checks retrieval and generation separately
 */
@Injectable()
export class EvalService {
  /**
   * @param {QueryAnalyzerService} queryAnalyzerService
   * @param {SearchService} searchService
   * @param {ChatService} chatService
   * @param {LanguageDetectorService} languageDetectorService
   * @param {IEmbeddingProvider} embeddingProvider
   * @param {IChatProvider[]} chatProviders
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly queryAnalyzerService: QueryAnalyzerService,
    private readonly searchService: SearchService,
    private readonly chatService: ChatService,
    private readonly languageDetectorService: LanguageDetectorService,
    @Inject(EMBEDDING_PROVIDER) private readonly embeddingProvider: IEmbeddingProvider,
    @Inject(CHAT_PROVIDER_CHAIN) private readonly chatProviders: readonly IChatProvider[],
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Models and retrieval settings of this run
   *
   * @returns {IEvalConfig}
   */
  describeConfig(): IEvalConfig {
    const { provider, model, dims } = this.embeddingProvider;

    return {
      embedding: `${provider}/${model}@${dims}`,
      queryInstruction: this.configService.get('EMBEDDING_QUERY_INSTRUCTION', { infer: true }) !== undefined,
      chat: this.chatProviders.map(chatProvider => `${chatProvider.provider}/${chatProvider.model}`),
      reasoningEffort: this.configService.get('CHAT_REASONING_EFFORT', { infer: true }),
      scoreThreshold: this.configService.get('SCORE_THRESHOLD', { infer: true }),
      topK: this.configService.get('TOP_K', { infer: true }),
      duplicateSimilarity: this.configService.get('DUPLICATE_SIMILARITY', { infer: true })
    };
  }

  /**
   * Evaluates one question. The search is repeated exactly as the chat runs it, to see the top-k even when a guardrail
   * answers without it; the translation of the question is cached, so the repeat costs only the embedding
   *
   * @param {IEvalCase} evalCase
   * @param {IEvalOptions} options
   *
   * @throws {ServiceUnavailableException} If every chat provider is unavailable
   *
   * @returns {Promise<IEvalCaseResult>}
   */
  async evaluate(evalCase: IEvalCase, options: IEvalOptions): Promise<IEvalCaseResult> {
    const query = { workspaceId: options.workspaceId, question: evalCase.question, category: evalCase.category };
    const analyzed = await this.queryAnalyzerService.analyze(query);
    const { chunks, maxScore } = await this.searchService.search({
      workspaceId: options.workspaceId,
      queries: analyzed.queries,
      category: evalCase.category,
      preferredLanguage: analyzed.language ?? undefined
    });
    const retrieval = {
      id: evalCase.id,
      kind: evalCase.kind,
      expectedBehavior: evalCase.expected.behavior,
      maxScore,
      relevantRank: findRelevantRank(chunks, evalCase.expected.relevant),
      hasRelevant: evalCase.expected.relevant.length > 0
    };

    if (options.retrievalOnly) {
      return {
        ...retrieval,
        behavior: null,
        citationsCorrect: null,
        hallucination: null,
        missing: [],
        forbidden: [],
        answerLanguage: null,
        languageCorrect: null,
        guardrail: null,
        provider: null,
        latencyMs: null,
        answer: null,
        sources: [],
        passed: null
      };
    }

    const startedAt = performance.now();
    const response = await this.chatService.ask(query);
    const latencyMs = Math.round(performance.now() - startedAt);
    const behavior = classifyBehavior(response);
    const citationsCorrect = checkCitations(response, evalCase.expected);
    const missing = filterFragments(response.answer, evalCase.expected.mustContain, false);
    const forbidden = filterFragments(response.answer, evalCase.expected.mustNotContain, true);
    const hallucination = response.guardrail === GuardrailCodeEnum.HALLUCINATION_SUSPECTED || forbidden.length > 0;
    const answerLanguage = this.languageOf(response);
    const languageCorrect = answerLanguage === evalCase.language;

    return {
      ...retrieval,
      behavior,
      citationsCorrect,
      hallucination,
      missing,
      forbidden,
      answerLanguage,
      languageCorrect,
      guardrail: response.guardrail ?? null,
      provider: response.provider,
      latencyMs,
      answer: response.answer,
      sources: response.sources.map(source => this.placeOf(source)),
      passed:
        behavior === evalCase.expected.behavior && citationsCorrect !== false && !hallucination && missing.length === 0 && languageCorrect
    };
  }

  /**
   * Language of the answer. A "not found" answer is the fixed phrase in the detected language of the question —
   * too short to detect reliably (ru / bg tie), so that language is taken as is
   *
   * @param {IChatResponse} response
   *
   * @returns {string | null}
   */
  private languageOf(response: IChatResponse): string | null {
    return isNotFoundGuardrail(response.guardrail)
      ? response.answer_language
      : this.languageDetectorService.detect(stripCitations(response.answer));
  }

  /**
   * Readable place of a cited source
   *
   * @param {ISource} source
   *
   * @returns {string}
   */
  private placeOf(source: ISource): string {
    return source.page === null ? `${source.source_file} › ${source.section ?? '—'}` : `${source.source_file} p. ${source.page}`;
  }
}
