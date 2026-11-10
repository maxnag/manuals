import { Module } from '@nestjs/common';

import { LanguageModule } from '../language/language.module';
import { ProvidersModule } from '../providers/providers.module';
import { DocumentRepository } from './repositories/document.repository';
import { EmbeddingModelRepository } from './repositories/embedding-model.repository';
import { IngestionService } from './services/ingestion.service';
import { MarkdownParserService } from './services/markdown-parser.service';
import { PDFParserService } from './services/p-d-f-parser.service';

/**
 * Ingestion module
 */
@Module({
  imports: [LanguageModule, ProvidersModule],
  providers: [IngestionService, PDFParserService, MarkdownParserService, DocumentRepository, EmbeddingModelRepository],
  exports: [IngestionService, DocumentRepository, EmbeddingModelRepository]
})
export class IngestionModule {}
