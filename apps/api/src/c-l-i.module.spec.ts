import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import path from 'node:path';

import { CLIModule } from './c-l-i.module';
import { EnvConfigModule } from './modules/config/env-config.module';
import { validateEnv } from './modules/config/helpers/env.helper';
import { EvalService } from './modules/eval/services/eval.service';
import { IngestionService } from './modules/ingestion/services/ingestion.service';
import { McpService } from './modules/mcp/services/mcp.service';
import { RedisService } from './modules/redis/services/redis.service';

const ENV_EXAMPLE = path.join(__dirname, '..', '..', '..', '.env.example');

describe('CLIModule (smoke)', () => {
  let moduleFixture: TestingModule;

  beforeAll(async () => {
    moduleFixture = await Test.createTestingModule({ imports: [CLIModule] })
      .overrideModule(EnvConfigModule)
      .useModule(ConfigModule.forRoot({ isGlobal: true, skipProcessEnv: true, envFilePath: ENV_EXAMPLE, validate: validateEnv }))
      .compile();
  });

  afterAll(async () => {
    await moduleFixture.close();
  });

  it('should resolve every dependency of the ingest, eval and MCP entry points', () => {
    expect(moduleFixture.get(IngestionService)).toBeInstanceOf(IngestionService);
    expect(moduleFixture.get(EvalService)).toBeInstanceOf(EvalService);
    expect(moduleFixture.get(McpService)).toBeInstanceOf(McpService);
  });

  it('should not pull Redis into the CLI', () => {
    expect(() => moduleFixture.get(RedisService, { strict: false })).toThrow();
  });
});
