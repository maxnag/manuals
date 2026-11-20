import { Injectable } from '@nestjs/common';

import { GuardrailCodeEnum } from '@manuals/shared';

import { extractErrorCodes } from '../../../helpers/error-code.helper';
import { IQueryAnalysisRequest } from '../interfaces/query.interface';
import { IRetrieval } from '../interfaces/retrieval.interface';
import { IRankedChunk } from '../interfaces/search.interface';
import { QueryAnalyzerService } from './query-analyzer.service';
import { SearchService } from './search.service';

/**
 * Retrieval of a question, shared by every entry point (chat, MCP, eval): analysis → search → guardrails.
 * The entry points differ only in what they do with the passages
 */
@Injectable()
export class RetrievalService {
  /**
   * @param {QueryAnalyzerService} queryAnalyzerService
   * @param {SearchService} searchService
   */
  constructor(
    private readonly queryAnalyzerService: QueryAnalyzerService,
    private readonly searchService: SearchService
  ) {}

  /**
   * Finds the passages that answer a question and checks whether they can answer it
   *
   * @param {IQueryAnalysisRequest} request
   *
   * @throws {Error} If the embedding model has no calibrated threshold, or the embedding provider or the database fails
   *
   * @returns {Promise<IRetrieval>}
   */
  async retrieve(request: IQueryAnalysisRequest): Promise<IRetrieval> {
    const { scoreThreshold, embedding } = request.providers;

    if (scoreThreshold === null) {
      throw new Error(
        `Embedding model ${embedding.provider}/${embedding.model}@${embedding.dims} is not calibrated: ` +
          'run pnpm eval -- --retrieval-only and set models.score_threshold'
      );
    }

    const found = await this.find(request);
    const guardrail = this.checkGuardrails(found.analyzed.question, found.chunks, found.maxScore, scoreThreshold);

    return { ...found, ...(guardrail === undefined ? {} : { guardrail }) };
  }

  /**
   * Finds the passages of a question without the guardrails: needs no threshold, so an embedding model can be
   * evaluated before it is calibrated
   *
   * @param {IQueryAnalysisRequest} request
   *
   * @throws {Error} If the embedding provider or the database fails
   *
   * @returns {Promise<IRetrieval>}
   */
  async find(request: IQueryAnalysisRequest): Promise<IRetrieval> {
    const analyzed = await this.queryAnalyzerService.analyze(request);
    const { chunks, maxScore } = await this.searchService.search({
      workspaceId: request.workspaceId,
      queries: analyzed.queries,
      categories: request.categories,
      preferredLanguage: analyzed.language ?? undefined,
      providers: request.providers
    });

    return { analyzed, chunks, maxScore };
  }

  /**
   * Guardrails that make answering from the passages pointless: the best one is below the similarity threshold
   * of the embedding model, or the question names an error code no passage contains
   *
   * @param {string} question
   * @param {IRankedChunk[]} chunks
   * @param {number | null} maxScore
   * @param {number} scoreThreshold Threshold of the embedding model of the workspace
   *
   * @returns {GuardrailCodeEnum | undefined}
   */
  private checkGuardrails(
    question: string,
    chunks: readonly IRankedChunk[],
    maxScore: number | null,
    scoreThreshold: number
  ): GuardrailCodeEnum | undefined {
    if (maxScore === null || maxScore < scoreThreshold) {
      return GuardrailCodeEnum.LOW_SCORE;
    }

    const codes = extractErrorCodes(question);
    const codeFound = chunks.some(chunk => extractErrorCodes(chunk.content).some(code => codes.includes(code)));

    return codes.length > 0 && !codeFound ? GuardrailCodeEnum.UNKNOWN_CODE : undefined;
  }
}
