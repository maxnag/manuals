import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { GuardrailCodeEnum, IChatResponse, ISource } from '@manuals/shared';

import { ChatService } from '../../chat/services/chat.service';
import { EnvType } from '../../config/helpers/env.helper';
import { LanguageDetectorService } from '../../language/services/language-detector.service';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { RetrievalService } from '../../search/services/retrieval.service';
import {
  checkCitations,
  classifyBehavior,
  filterFragments,
  findRelevantRank,
  isNotFoundGuardrail,
  matchesPassage,
  stripCitations
} from '../helpers/eval-metrics.helper';
import { IEvalCase, IEvalCaseResult, IEvalConfig, IEvalOptions } from '../interfaces/eval.interface';

/**
 * Runs eval questions through the same retrieval and chat services the API uses
 * and checks retrieval and generation separately
 */
@Injectable()
export class EvalService {
  /**
   * @param {RetrievalService} retrievalService
   * @param {ChatService} chatService
   * @param {LanguageDetectorService} languageDetectorService
   * @param {WorkspaceProvidersService} workspaceProvidersService
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly retrievalService: RetrievalService,
    private readonly chatService: ChatService,
    private readonly languageDetectorService: LanguageDetectorService,
    private readonly workspaceProvidersService: WorkspaceProvidersService,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Models and retrieval settings of a run over a workspace
   *
   * @param {string} workspaceId
   *
   * @throws {ConflictException} If the workspace has no API key and may not use the providers of the server
   *
   * @returns {Promise<IEvalConfig>}
   */
  async describeConfig(workspaceId: string): Promise<IEvalConfig> {
    const providers = await this.workspaceProvidersService.forWorkspace(workspaceId);
    const { provider, model, dims } = providers.embedding;

    return {
      embedding: `${provider}/${model}@${dims}`,
      queryInstruction: this.configService.get('EMBEDDING_QUERY_INSTRUCTION', { infer: true }) !== undefined,
      chat: providers.chat.map(chatProvider => `${chatProvider.provider}/${chatProvider.model}`),
      reasoningEffort: this.configService.get('CHAT_REASONING_EFFORT', { infer: true }),
      scoreThreshold: providers.scoreThreshold,
      topK: this.configService.get('TOP_K', { infer: true }),
      duplicateSimilarity: providers.duplicateSimilarity
    };
  }

  /**
   * Evaluates one question. Search runs on its own first, without the guardrails, to see the top-k even when a guardrail
   * answers without it and to evaluate a model that is not calibrated yet; the chat repeats it, but the translation of
   * the question is cached, so the repeat costs only the embedding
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
    const providers = await this.workspaceProvidersService.forWorkspace(options.workspaceId);
    const { chunks, maxScore } = await this.retrievalService.find({ ...query, providers });
    const retrieval = {
      id: evalCase.id,
      kind: evalCase.kind,
      expectedBehavior: evalCase.expected.behavior,
      maxScore,
      relevantRank: findRelevantRank(chunks, evalCase.expected.relevant),
      hasRelevant: evalCase.expected.relevant.length > 0,
      retrieved: chunks.map(chunk => ({
        source: chunk.sourceFile,
        section: chunk.section,
        page: chunk.pageFrom,
        language: chunk.language,
        score: chunk.score,
        relevant: evalCase.expected.relevant.some(passage => matchesPassage(chunk.sourceFile, chunk.section, passage))
      }))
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
   * too short to detect reliably (uk / bg tie), so that language is taken as is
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
