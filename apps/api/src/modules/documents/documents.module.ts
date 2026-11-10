import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';

import { INGESTION_QUEUE } from '../../constants';
import { AuthModule } from '../auth/auth.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { StorageModule } from '../storage/storage.module';
import { IngestionConsumer } from './consumers/ingestion.consumer';
import { DocumentsController } from './controllers/documents.controller';
import { DocumentsService } from './services/documents.service';

/**
 * Documents module: uploads, their storage and background ingestion. HTTP only: the CLI ingests synchronously
 */
@Module({
  imports: [AuthModule, IngestionModule, StorageModule, BullModule.registerQueue({ name: INGESTION_QUEUE })],
  controllers: [DocumentsController],
  providers: [DocumentsService, IngestionConsumer]
})
export class DocumentsModule {}
