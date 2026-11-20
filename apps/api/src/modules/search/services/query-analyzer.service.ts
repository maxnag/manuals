import { Injectable, Logger } from '@nestjs/common';

import {
  LANGUAGE_QUERY_RELIABLE_MIN_LETTERS,
  LANGUAGE_QUERY_TIE_MARGIN,
  LANGUAGE_WORKSPACE_MIN_LEADER_SHARE,
  QUERY_TRANSLATION_MAX_LANGUAGES
} from '../../../constants';
import { LanguageDetectorService } from '../../language/services/language-detector.service';
import { pickDocumentLanguages, pickTextLanguage } from '../helpers/query-language.helper';
import { IAnalyzedQuery, IQueryAnalysisRequest } from '../interfaces/query.interface';
import { SearchRepository } from '../repositories/search.repository';
import { QueryTranslatorService } from './query-translator.service';

/**
 * Prepares a question for the search: detects its language and, when no document of the workspace is written in it,
 * adds translations into the most frequent document languages (multi-query)
 */
@Injectable()
export class QueryAnalyzerService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(QueryAnalyzerService.name);

  /**
   * @param {LanguageDetectorService} languageDetectorService
   * @param {QueryTranslatorService} queryTranslatorService
   * @param {SearchRepository} searchRepository
   */
  constructor(
    private readonly languageDetectorService: LanguageDetectorService,
    private readonly queryTranslatorService: QueryTranslatorService,
    private readonly searchRepository: SearchRepository
  ) {}

  /**
   * Analyses a question. On a short question the detector's near tie is broken in favour of a document language, and the
   * language the translating model names wins over the detector's guess. A full sentence is never tie-broken towards the
   * documents: a Russian question to a Ukrainian manual scores ru 0.839 / uk 0.829 and would be answered in Ukrainian;
   * only the alphabets break its near tie of Russian, Ukrainian and Belarusian
   *
   * @param {IQueryAnalysisRequest} request
   *
   * @returns {Promise<IAnalyzedQuery>}
   */
  async analyze(request: IQueryAnalysisRequest): Promise<IAnalyzedQuery> {
    const question = request.question.trim();
    const documentLanguages = pickDocumentLanguages(
      await this.searchRepository.findLanguages(request.workspaceId, request.categories ?? []),
      LANGUAGE_WORKSPACE_MIN_LEADER_SHARE
    );
    const ranking = this.languageDetectorService.rank(question);
    const short = question.replaceAll(/\P{L}/gu, '').length < LANGUAGE_QUERY_RELIABLE_MIN_LETTERS;
    const detected = pickTextLanguage(question, ranking, short ? documentLanguages : [], LANGUAGE_QUERY_TIE_MARGIN);
    const targets =
      detected === null || documentLanguages.includes(detected) ? [] : documentLanguages.slice(0, QUERY_TRANSLATION_MAX_LANGUAGES);
    const { sourceLanguage, translations } = await this.queryTranslatorService.translate(question, targets, request.providers.chat);
    const language = short ? (sourceLanguage ?? detected) : detected;

    this.logger.debug({
      message: 'Query analyzed',
      detected_language: detected,
      model_language: sourceLanguage,
      language,
      document_languages: documentLanguages,
      translations: translations.map(translation => translation.language)
    });

    return {
      question,
      language,
      documentLanguages,
      translations,
      queries: [question, ...translations.map(translation => translation.text)]
    };
  }
}
