import { Module } from '@nestjs/common';

import { LanguageModule } from '../language/language.module';
import { ProvidersModule } from '../providers/providers.module';
import { SessionModule } from '../session/session.module';
import { CategoriesController } from './controllers/categories.controller';
import { SearchRepository } from './repositories/search.repository';
import { QueryAnalyzerService } from './services/query-analyzer.service';
import { QueryTranslatorService } from './services/query-translator.service';
import { RetrievalService } from './services/retrieval.service';
import { SearchService } from './services/search.service';
import { TranslationCacheService } from './services/translation-cache.service';

/**
 * Search module: question analysis (language, translations), retrieval of the chunks that answer it and the guardrails
 * that decide whether they can
 */
@Module({
  imports: [SessionModule, ProvidersModule, LanguageModule],
  controllers: [CategoriesController],
  providers: [SearchService, SearchRepository, QueryAnalyzerService, QueryTranslatorService, TranslationCacheService, RetrievalService],
  exports: [SearchService, RetrievalService]
})
export class SearchModule {}
