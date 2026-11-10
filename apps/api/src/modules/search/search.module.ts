import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { LanguageModule } from '../language/language.module';
import { ProvidersModule } from '../providers/providers.module';
import { CategoriesController } from './controllers/categories.controller';
import { SearchRepository } from './repositories/search.repository';
import { QueryAnalyzerService } from './services/query-analyzer.service';
import { QueryTranslatorService } from './services/query-translator.service';
import { SearchService } from './services/search.service';
import { TranslationCacheService } from './services/translation-cache.service';

/**
 * Search module: question analysis (language, translations) and retrieval of the chunks that answer it
 */
@Module({
  imports: [AuthModule, ProvidersModule, LanguageModule],
  controllers: [CategoriesController],
  providers: [SearchService, SearchRepository, QueryAnalyzerService, QueryTranslatorService, TranslationCacheService],
  exports: [SearchService, QueryAnalyzerService]
})
export class SearchModule {}
