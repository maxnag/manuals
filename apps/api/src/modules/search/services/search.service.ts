import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { ICategory } from '@manuals/shared';

import { SEARCH_CANDIDATES_PER_QUERY, SEARCH_RRF_K } from '../../../constants';
import { extractErrorCodes } from '../../../helpers/error-code.helper';
import { EnvType } from '../../config/helpers/env.helper';
import { ModelRepository } from '../../providers/repositories/model.repository';
import { rankByCodeMatch } from '../helpers/code-match.helper';
import { fuseRankings } from '../helpers/rank-fusion.helper';
import { collapseTranslations } from '../helpers/translation-dedup.helper';
import { ISearchRequest, ISearchResult } from '../interfaces/search.interface';
import { SearchRepository } from '../repositories/search.repository';

/**
 * Retrieval: embeds every query, takes the nearest chunks of each, adds a ranking of the candidates that contain
 * the codes of the question, fuses the rankings (RRF), collapses translations of the same passage and cuts the top-k
 */
@Injectable()
export class SearchService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(SearchService.name);

  /**
   * @param {SearchRepository} searchRepository
   * @param {ModelRepository} modelRepository
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly searchRepository: SearchRepository,
    private readonly modelRepository: ModelRepository,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Categories of the workspace manuals; with selected categories, those categories, marked, and the other categories
   * of the manuals that have all of them
   *
   * @param {string} workspaceId
   * @param {string[]} selected
   *
   * @returns {Promise<ICategory[]>}
   */
  listCategories(workspaceId: string, selected: readonly string[] = []): Promise<ICategory[]> {
    return this.searchRepository.findCategories(workspaceId, selected);
  }

  /**
   * Searches the workspace with all queries of the request
   *
   * @param {ISearchRequest} request
   *
   * @throws {Error} If there is no query, or the embedding provider or the database fails
   *
   * @returns {Promise<ISearchResult>}
   */
  async search(request: ISearchRequest): Promise<ISearchResult> {
    const startedAt = performance.now();
    const queries = [...new Set(request.queries.map(query => query.trim()).filter(Boolean))];

    if (queries.length === 0) {
      throw new Error('At least one non-empty query is required');
    }

    const { embedding, duplicateSimilarity } = request.providers;
    const { provider, model, dims } = embedding;
    const modelId = await this.modelRepository.findEmbeddingModelId(provider, model, dims);

    if (modelId === null) {
      this.logger.warn({ message: 'No document is embedded with the active model: run ingestion', provider, model, dims });

      return { chunks: [], maxScore: null, candidateCount: 0 };
    }

    const vectors = await Promise.all(queries.map(query => embedding.embedQuery(query)));
    const rankings = await Promise.all(
      vectors.map(vector =>
        this.searchRepository.findNearest({
          workspaceId: request.workspaceId,
          modelId,
          dims,
          vector,
          categories: request.categories ?? [],
          limit: SEARCH_CANDIDATES_PER_QUERY
        })
      )
    );
    const codes = [...new Set(queries.flatMap(query => extractErrorCodes(query)))];
    const codeRanking = rankByCodeMatch(rankings, codes);
    const fused = fuseRankings(codeRanking.length > 0 ? [...rankings, codeRanking] : rankings, SEARCH_RRF_K);
    const topK: number = request.topK ?? this.configService.get('TOP_K', { infer: true });
    const chunks = collapseTranslations(fused, duplicateSimilarity, request.preferredLanguage).slice(0, topK);
    const maxScore = fused.length > 0 ? Math.max(...fused.map(chunk => chunk.score)) : null;

    this.logger.debug({
      message: 'Search',
      queries: queries.length,
      codes: codes.length,
      code_matches: codeRanking.length,
      candidates: fused.length,
      chunks: chunks.length,
      collapsed_translations: chunks.reduce((sum, chunk) => sum + chunk.duplicateIds.length, 0),
      max_score: maxScore,
      latency_ms: Math.round(performance.now() - startedAt)
    });

    return { chunks, maxScore, candidateCount: fused.length };
  }
}
