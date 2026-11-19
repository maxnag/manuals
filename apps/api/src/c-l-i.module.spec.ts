import { Test, TestingModule } from '@nestjs/testing';

import { CLIModule } from './c-l-i.module';
import { EvalService } from './modules/eval/services/eval.service';
import { IngestionService } from './modules/ingestion/services/ingestion.service';
import { McpService } from './modules/mcp/services/mcp.service';
import { RedisService } from './modules/redis/services/redis.service';

jest.mock('./modules/config/env-config.module', () => {
  const { Module } = jest.requireActual<typeof import('@nestjs/common')>('@nestjs/common');
  const { ConfigModule } = jest.requireActual<typeof import('@nestjs/config')>('@nestjs/config');
  const path = jest.requireActual<typeof import('node:path')>('node:path');
  const { validateEnv } = jest.requireActual<typeof import('./modules/config/helpers/env.helper')>('./modules/config/helpers/env.helper');

  /**
   * The configuration module of the app, read from .env.example instead of the developer's .env: the real module reads
   * and validates .env as soon as its file is imported, before a TestingModule could override it, so the smoke test
   * would depend on whatever the local .env holds
   */
  class EnvConfigModule {}

  Module({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        skipProcessEnv: true,
        envFilePath: path.join(__dirname, '..', '..', '..', '.env.example'),
        validate: validateEnv
      })
    ]
  })(EnvConfigModule);

  return { EnvConfigModule };
});

describe('CLIModule (smoke)', () => {
  let moduleFixture: TestingModule | undefined;

  /**
   * The compiled CLI module; a failed compile is reported by beforeAll, not as a second error here
   */
  const compiled = (): TestingModule => {
    if (!moduleFixture) {
      throw new Error('CLIModule did not compile, see the error of beforeAll');
    }

    return moduleFixture;
  };

  beforeAll(async () => {
    moduleFixture = await Test.createTestingModule({ imports: [CLIModule] }).compile();
  });

  afterAll(async () => {
    await moduleFixture?.close();
  });

  it('should resolve every dependency of the ingest, eval and MCP entry points', () => {
    expect(compiled().get(IngestionService)).toBeInstanceOf(IngestionService);
    expect(compiled().get(EvalService)).toBeInstanceOf(EvalService);
    expect(compiled().get(McpService)).toBeInstanceOf(McpService);
  });

  it('should not pull Redis into the CLI', () => {
    expect(() => compiled().get(RedisService, { strict: false })).toThrow();
  });
});
