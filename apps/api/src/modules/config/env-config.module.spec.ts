import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { EnvType } from './helpers/env.helper';

/**
 * Variables set for the test; process.env takes precedence over any .env file, so the result does not depend on it.
 * ConfigModule.forRoot() runs inside the @Module decorator, i.e. when env-config.module is first loaded, so the module
 * is required only after these variables are set
 */
const TEST_ENV: Record<string, string> = {
  DATABASE_URL: 'postgres://rag:rag@localhost:5432/rag_test',
  REDIS_URL: 'redis://localhost:6579',
  AUTH_JWT_SECRET: 'a-test-secret-of-at-least-thirty-two-chars',
  PROVIDER_ENV_FALLBACK: 'true',
  EMBEDDING_PROVIDER: 'ollama',
  EMBEDDING_MODEL: 'qwen3-embedding:8b',
  EMBEDDING_DIMS: '1024',
  CHAT_PROVIDERS: 'ollama',
  OLLAMA_CHAT_MODEL: 'qwen3.8:27b-mlx',
  CUSTOM_API_KEY: '',
  EMBEDDING_QUERY_INSTRUCTION: '   '
};

describe('EnvConfigModule (unit)', () => {
  const original = { ...process.env };
  let moduleFixture: TestingModule;
  let configService: ConfigService<EnvType, true>;

  beforeAll(async () => {
    Object.assign(process.env, TEST_ENV);

    const { EnvConfigModule } = jest.requireActual<typeof import('./env-config.module')>('./env-config.module');

    moduleFixture = await Test.createTestingModule({ imports: [EnvConfigModule] }).compile();
    configService = moduleFixture.get(ConfigService);
  });

  afterAll(async () => {
    await moduleFixture.close();
    process.env = original;
  });

  it('should be defined', () => {
    expect(configService).toBeDefined();
  });

  it('reads blank variables as "not set", not as the raw empty string of process.env', () => {
    expect(configService.get('CUSTOM_API_KEY', { infer: true })).toBeUndefined();
    expect(configService.get('EMBEDDING_QUERY_INSTRUCTION', { infer: true })).toBeUndefined();
  });

  it('returns parsed values, not the raw strings of process.env', () => {
    expect(configService.get('EMBEDDING_DIMS', { infer: true })).toBe(1024);
    expect(configService.get('CHAT_PROVIDERS', { infer: true })).toEqual(['ollama']);
  });
});
