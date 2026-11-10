import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { ConsoleLogger, LogLevel } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { CLIModule } from './c-l-i.module';
import { McpService } from './modules/mcp/services/mcp.service';

/**
 * Nest logger that writes every level to stderr: stdout of a stdio MCP server carries only JSON-RPC messages,
 * a single log line there breaks the protocol
 */
class StderrLogger extends ConsoleLogger {
  /**
   * Prints like the console logger, always to stderr
   *
   * @param {unknown[]} messages
   * @param {string} context
   * @param {LogLevel} logLevel
   * @param {'stdout' | 'stderr'} _writeStreamType
   * @param {unknown} errorStack
   *
   * @returns {void}
   */
  protected override printMessages(
    messages: unknown[],
    context?: string,
    logLevel?: LogLevel,
    _writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown
  ): void {
    super.printMessages(messages, context, logLevel, 'stderr', errorStack);
  }
}

/**
 * Starts the MCP server on stdio; it stops when the client closes stdin
 *
 * @returns {Promise<void>}
 */
const main = async (): Promise<void> => {
  const app = await NestFactory.createApplicationContext(CLIModule, {
    logger: new StderrLogger({ logLevels: ['log', 'warn', 'error', 'fatal'] })
  });
  const server = app.get(McpService).createServer();

  server.server.onclose = () => void app.close();
  await server.connect(new StdioServerTransport());
};

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`);
  process.exitCode = 1;
});
