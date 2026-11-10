import { Module } from '@nestjs/common';

import { EnvConfigModule } from './modules/config/env-config.module';
import { DatabaseModule } from './modules/database/database.module';
import { EvalModule } from './modules/eval/eval.module';
import { IngestionModule } from './modules/ingestion/ingestion.module';
import { McpModule } from './modules/mcp/mcp.module';

/**
 * Root module of the command-line tools and the MCP server: no HTTP, no Redis
 */
@Module({
  imports: [EnvConfigModule, DatabaseModule, IngestionModule, EvalModule, McpModule]
})
export class CLIModule {}
