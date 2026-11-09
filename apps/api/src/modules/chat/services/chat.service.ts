import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ChatMessageRoleEnum, GuardrailCodeEnum, IChatResponse } from '@manuals/shared';

import { CHAT_ANSWER_MAX_TOKENS, CHAT_ANSWER_TIMEOUT_MS } from '../../../constants';
import { extractErrorCodes } from '../../../helpers/error-code.helper';
import { readPrompt } from '../../../helpers/prompt.helper';
import { EnvType } from '../../config/helpers/env.helper';
import { FallbackChatService } from '../../providers/services/fallback-chat.service';
import { IAnalyzedQuery } from '../../search/interfaces/query.interface';
import { IRankedChunk } from '../../search/interfaces/search.interface';
import { QueryAnalyzerService } from '../../search/services/query-analyzer.service';
import { SearchService } from '../../search/services/search.service';
import { buildAnswerMessage, findUnsupportedCodes, isNotFound, notFoundAnswer, renderCitations, toSource } from '../helpers/answer.helper';
import { IChatQuery } from '../interfaces/chat.interface';

/**
 * Answers a question from the manuals: analysis → search → guardrails → generation → post-validation
 */
@Injectable()
export class ChatService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(ChatService.name);

  /**
   * Static system prompt of the answer
   *
   * @var {string}
   */
  private readonly prompt = readPrompt('answer.md');

  /**
   * @param {QueryAnalyzerService} queryAnalyzerService
   * @param {SearchService} searchService
   * @param {FallbackChatService} fallbackChatService
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly queryAnalyzerService: QueryAnalyzerService,
    private readonly searchService: SearchService,
    private readonly fallbackChatService: FallbackChatService,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Answers a question. The model is not called when the best fragment is below the similarity threshold (G1) or when
   * the question names an error code no fragment contains; then the answer is "not found" in the language of the question
   *
   * @param {IChatQuery} query
   *
   * @throws {ServiceUnavailableException} If every chat provider is unavailable
   *
   * @returns {Promise<IChatResponse>}
   */
  async ask(query: IChatQuery): Promise<IChatResponse> {
    const startedAt = performance.now();
    const analyzed = await this.queryAnalyzerService.analyze(query);
    const { chunks, maxScore } = await this.searchService.search({
      workspaceId: query.workspaceId,
      queries: analyzed.queries,
      category: query.category,
      preferredLanguage: analyzed.language ?? undefined
    });
    const guardrail = this.checkBeforeGeneration(analyzed, chunks, maxScore);
    const response = guardrail === undefined ? await this.generate(analyzed, chunks, query.category) : this.notFound(analyzed, guardrail);

    this.logger.log({
      message: 'Question answered',
      language: analyzed.language,
      translations: analyzed.translations.length,
      max_score: maxScore,
      chunks: chunks.length,
      cited: response.sources.length,
      provider: response.provider,
      guardrail: response.guardrail ?? null,
      latency_ms: Math.round(performance.now() - startedAt)
    });

    return response;
  }

  /**
   * Guardrails that make calling the model pointless
   *
   * @param {IAnalyzedQuery} analyzed
   * @param {IRankedChunk[]} chunks
   * @param {number | null} maxScore
   *
   * @returns {GuardrailCodeEnum | undefined}
   */
  private checkBeforeGeneration(
    analyzed: IAnalyzedQuery,
    chunks: readonly IRankedChunk[],
    maxScore: number | null
  ): GuardrailCodeEnum | undefined {
    if (maxScore === null || maxScore < this.configService.get('SCORE_THRESHOLD', { infer: true })) {
      return GuardrailCodeEnum.LOW_SCORE;
    }

    const codes = extractErrorCodes(analyzed.question);
    const codeFound = chunks.some(chunk => extractErrorCodes(chunk.content).some(code => codes.includes(code)));

    return codes.length > 0 && !codeFound ? GuardrailCodeEnum.UNKNOWN_CODE : undefined;
  }

  /**
   * Generates the answer, renders its citations and checks that it cites only the context and names only codes from it
   *
   * @param {IAnalyzedQuery} analyzed
   * @param {IRankedChunk[]} chunks
   * @param {string | undefined} category
   *
   * @returns {Promise<IChatResponse>}
   */
  private async generate(analyzed: IAnalyzedQuery, chunks: readonly IRankedChunk[], category?: string): Promise<IChatResponse> {
    const result = await this.fallbackChatService.generate({
      system: this.prompt,
      messages: [{ role: ChatMessageRoleEnum.USER, content: buildAnswerMessage(analyzed.question, analyzed.language, chunks) }],
      temperature: 0,
      maxTokens: CHAT_ANSWER_MAX_TOKENS,
      reasoningEffort: this.configService.get('CHAT_REASONING_EFFORT', { infer: true }),
      timeoutMs: CHAT_ANSWER_TIMEOUT_MS
    });
    const usedChunks = chunks.map(chunk => ({ ...toSource(chunk), chunk_id: chunk.id, content: chunk.content }));
    const common = {
      answer_language: analyzed.language,
      used_chunks: usedChunks,
      provider: result.provider,
      translated_queries: analyzed.translations.map(translation => translation.text)
    };

    if (isNotFound(result.text, notFoundAnswer(analyzed.language))) {
      return { ...common, answer: result.text, category: category ?? null, sources: [], guardrail: GuardrailCodeEnum.NOT_IN_CONTEXT };
    }

    const { text, cited, invalid } = renderCitations(result.text, chunks);
    const unsupportedCodes = findUnsupportedCodes(result.text, chunks);
    const citedCategories = [...new Set(cited.map(chunk => chunk.category))];

    if (invalid.length > 0 || unsupportedCodes.length > 0) {
      this.logger.warn({
        message: 'Answer cites or names what is not in the context',
        invalid_citations: invalid,
        unsupported_codes: unsupportedCodes
      });
    }

    return {
      ...common,
      answer: text,
      category: category ?? (citedCategories.length === 1 ? (citedCategories[0] ?? null) : null),
      sources: cited.map(toSource),
      ...(invalid.length > 0 || unsupportedCodes.length > 0 ? { guardrail: GuardrailCodeEnum.HALLUCINATION_SUSPECTED } : {})
    };
  }

  /**
   * "Not found" answer without calling the model
   *
   * @param {IAnalyzedQuery} analyzed
   * @param {GuardrailCodeEnum} guardrail
   *
   * @returns {IChatResponse}
   */
  private notFound(analyzed: IAnalyzedQuery, guardrail: GuardrailCodeEnum): IChatResponse {
    return {
      answer: notFoundAnswer(analyzed.language),
      answer_language: analyzed.language,
      category: null,
      sources: [],
      used_chunks: [],
      provider: null,
      translated_queries: analyzed.translations.map(translation => translation.text),
      guardrail
    };
  }
}
