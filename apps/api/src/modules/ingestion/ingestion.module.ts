import { Module } from '@nestjs/common';

import { LanguageModule } from '../language/language.module';
import { ProvidersModule } from '../providers/providers.module';
import { DocumentRepository } from './repositories/document.repository';
import { ApplianceClassifierService } from './services/appliance-classifier.service';
import { IngestionService } from './services/ingestion.service';
import { MarkdownParserService } from './services/markdown-parser.service';
import { PDFParserService } from './services/p-d-f-parser.service';

/**
 * Ingestion module
 */
@Module({
  imports: [LanguageModule, ProvidersModule],
  providers: [IngestionService, ApplianceClassifierService, PDFParserService, MarkdownParserService, DocumentRepository],
  exports: [IngestionService, DocumentRepository]
})
export class IngestionModule {}
