import { Module } from '@nestjs/common';

import { DocumentsModule } from '../documents/documents.module';
import { ProvidersModule } from '../providers/providers.module';
import { SessionModule } from '../session/session.module';
import { SettingsController } from './controllers/settings.controller';
import { SettingsService } from './services/settings.service';

/**
 * Settings module: the API keys a workspace pays with
 */
@Module({
  imports: [SessionModule, ProvidersModule, DocumentsModule],
  controllers: [SettingsController],
  providers: [SettingsService]
})
export class SettingsModule {}
