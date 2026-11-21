import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ChatMessageRoleEnum, GuardrailCodeEnum, IChatResponse } from '@manuals/shared';

import { CHAT_ANSWER_MAX_TOKENS, CHAT_ANSWER_TIMEOUT_MS } from '../../../constants';
import { readPrompt } from '../../../helpers/prompt.helper';
import { EnvType } from '../../config/helpers/env.helper';
import { IChatProvider } from '../../providers/interfaces/chat-provider.interface';
import { FallbackChatService } from '../../providers/services/fallback-chat.service';
import { WorkspaceProvidersService } from '../../providers/services/workspace-providers.service';
import { IAnalyzedQuery } from '../../search/interfaces/query.interface';
import { IRankedChunk } from '../../search/interfaces/search.interface';
import { RetrievalService } from '../../search/services/retrieval.service';
import {
  buildAnswerMessage,
  findImages,
  findUnsupportedCodes,
  findUnsupportedLinks,
  isNotFound,
  notFoundAnswer,
  removeImages,
  renderCitations,
  toSource
} from '../helpers/answer.helper';
import { IChatQuery } from '../interfaces/chat.interface';

/**
 * Answers a question from the manuals: retrieval (analysis → search → guardrails) → generation → post-validation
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
   * @param {RetrievalService} retrievalService
   * @param {FallbackChatService} fallbackChatService
   * @param {WorkspaceProvidersService} workspaceProvidersService
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly retrievalService: RetrievalService,
    private readonly fallbackChatService: FallbackChatService,
    private readonly workspaceProvidersService: WorkspaceProvidersService,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Answers a question. The model is not called when the best fragment is below the similarity threshold (G1) or when
   * the question names an error code no fragment contains; then the answer is "not found" in the language of the question
   *
   * @param {IChatQuery} query
   *
   * @throws {ConflictException} If the workspace has no API key and may not use the providers of the server
   * @throws {ServiceUnavailableException} If every chat provider is unavailable
   *
   * @returns {Promise<IChatResponse>}
   */
  async ask(query: IChatQuery): Promise<IChatResponse> {
    const startedAt = performance.now();
    const providers = await this.workspaceProvidersService.forWorkspace(query.workspaceId);
    const { analyzed, chunks, maxScore, guardrail } = await this.retrievalService.retrieve({
      workspaceId: query.workspaceId,
      question: query.question,
      categories: query.categories ?? [],
      providers
    });
    const response = guardrail === undefined ? await this.generate(analyzed, chunks, providers.chat) : this.notFound(analyzed, guardrail);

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
   * Generates the answer, renders its citations and checks that it cites the context, only the context, and names only
   * codes and links from it. An answer without a single citation cannot be checked by the user — the usual goal of a
   * manual that tells the model to skip the sources — so it is flagged like a citation of a fragment that was not given.
   * Images are removed and flagged: an answer is text, and an image address can carry the question away. The warning
   * counts links and images instead of naming them, since such an address may hold the question
   *
   * @param {IAnalyzedQuery} analyzed
   * @param {IRankedChunk[]} chunks
   * @param {IChatProvider[]} chatProviders Chain of the workspace
   *
   * @returns {Promise<IChatResponse>}
   */
  private async generate(
    analyzed: IAnalyzedQuery,
    chunks: readonly IRankedChunk[],
    chatProviders: readonly IChatProvider[]
  ): Promise<IChatResponse> {
    const result = await this.fallbackChatService.generate(chatProviders, {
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
      return { ...common, answer: result.text, sources: [], guardrail: GuardrailCodeEnum.NOT_IN_CONTEXT };
    }

    const images = findImages(result.text).length;
    const answer = removeImages(result.text);
    const { text, cited, invalid } = renderCitations(answer, chunks);
    const unsupportedCodes = findUnsupportedCodes(answer, chunks);
    const unsupportedLinks = findUnsupportedLinks(answer, chunks).length;
    const uncited = cited.length === 0;
    const suspected = uncited || images > 0 || unsupportedLinks > 0 || invalid.length > 0 || unsupportedCodes.length > 0;

    if (suspected) {
      this.logger.warn({
        message: 'Answer cites or names what is not in the context',
        uncited,
        images,
        unsupported_links: unsupportedLinks,
        invalid_citations: invalid,
        unsupported_codes: unsupportedCodes
      });
    }

    return {
      ...common,
      answer: text,
      sources: cited.map(toSource),
      ...(suspected ? { guardrail: GuardrailCodeEnum.HALLUCINATION_SUSPECTED } : {})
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
      sources: [],
      used_chunks: [],
      provider: null,
      translated_queries: analyzed.translations.map(translation => translation.text),
      guardrail
    };
  }
}
