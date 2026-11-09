import { Module } from '@nestjs/common';

import { EnvConfigModule } from './modules/config/env-config.module';
import { DatabaseModule } from './modules/database/database.module';
import { IngestionModule } from './modules/ingestion/ingestion.module';

/**
 * Root module of the command-line tools: no HTTP, no Redis
 */
@Module({
  imports: [EnvConfigModule, DatabaseModule, IngestionModule]
})
export class CLIModule {}
