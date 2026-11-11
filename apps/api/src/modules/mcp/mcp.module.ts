import { Module } from '@nestjs/common';

import { ProvidersModule } from '../providers/providers.module';
import { SearchModule } from '../search/search.module';
import { McpService } from './services/mcp.service';

/**
 * MCP module: exposes the search over the manuals as tools for MCP clients such as Claude Code
 */
@Module({
  imports: [ProvidersModule, SearchModule],
  providers: [McpService],
  exports: [McpService]
})
export class McpModule {}
