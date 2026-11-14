import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { INGESTION_QUEUE } from '../../constants';
import { IngestionModule } from '../ingestion/ingestion.module';
import { ProvidersModule } from '../providers/providers.module';
import { SessionModule } from '../session/session.module';
import { StorageModule } from '../storage/storage.module';
import { IngestionConsumer } from './consumers/ingestion.consumer';
import { DocumentsController } from './controllers/documents.controller';
import { DocumentsService } from './services/documents.service';
import { EmbeddingBackfillService } from './services/embedding-backfill.service';

/**
 * Documents module: uploads, their storage and background ingestion. HTTP only: the CLI ingests synchronously
 */
@Module({
  imports: [SessionModule, IngestionModule, ProvidersModule, StorageModule, BullModule.registerQueue({ name: INGESTION_QUEUE })],
  controllers: [DocumentsController],
  providers: [DocumentsService, EmbeddingBackfillService, IngestionConsumer],
  exports: [DocumentsService]
})
export class DocumentsModule {}
