import { createMock } from '@golevelup/ts-jest';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { HealthCheckStatusEnum, HealthStatusEnum } from '@manuals/shared';

import { RedisService } from '../../redis/services/redis.service';
import { HealthRepository } from '../repositories/health.repository';
import { HealthService } from './health.service';

const EMBEDDING_MODEL = 'qwen3-embedding:8b';
const CHAT_MODEL = 'qwen3.8:27b-mlx';

const baseConfig: Record<string, unknown> = {
  EMBEDDING_PROVIDER: 'ollama',
  EMBEDDING_MODEL,
  CHAT_PROVIDERS: ['ollama'],
  OLLAMA_CHAT_MODEL: CHAT_MODEL,
  OLLAMA_BASE_URL: 'http://localhost:11434/v1'
};

const ollamaModelList = (ids: string[]): Response => new Response(JSON.stringify({ data: ids.map(id => ({ id })) }), { status: 200 });

describe('HealthService (unit)', () => {
  let moduleFixture: TestingModule;
  let healthService: HealthService;
  let redisService: RedisService;
  let healthRepository: HealthRepository;
  let configService: ConfigService;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;

  const useConfig = (overrides: Record<string, unknown> = {}): void => {
    const config = { ...baseConfig, ...overrides };

    jest.spyOn(configService, 'get').mockImplementation((key: string) => config[key]);
  };

  beforeEach(async () => {
    redisService = createMock<RedisService>();
    healthRepository = createMock<HealthRepository>();
    configService = createMock<ConfigService>();

    moduleFixture = await Test.createTestingModule({
      providers: [
        HealthService,
        { provide: RedisService, useValue: redisService },
        { provide: HealthRepository, useValue: healthRepository },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    healthService = moduleFixture.get<HealthService>(HealthService);

    useConfig();
    jest.spyOn(healthRepository, 'readDatabaseStatus').mockResolvedValue({ pgvector_version: '0.8.7', migrations_applied: 2 });
    jest.spyOn(redisService.client, 'ping').mockResolvedValue('PONG');
    jest.spyOn(redisService.client, 'config').mockResolvedValue(['maxmemory-policy', 'noeviction'] as never);
    fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(() => Promise.resolve(ollamaModelList([EMBEDDING_MODEL, CHAT_MODEL])));
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(healthService).toBeDefined();
  });

  describe('check()', () => {
    it('reports "ok" with details and latency when every dependency is up', async () => {
      const result = await healthService.check();

      expect(result.status).toBe(HealthStatusEnum.OK);
      expect(result.checks.postgres).toMatchObject({
        status: HealthCheckStatusEnum.UP,
        details: { pgvector_version: '0.8.7', iterative_scan: true, migrations_applied: 2 }
      });
      expect(result.checks.redis).toMatchObject({ status: HealthCheckStatusEnum.UP, details: { maxmemory_policy: 'noeviction' } });
      expect(result.checks.ollama).toMatchObject({ status: HealthCheckStatusEnum.UP, details: { models: [EMBEDDING_MODEL, CHAT_MODEL] } });
      expect(typeof result.checks.postgres.latency_ms).toBe('number');
    });

    describe('postgres', () => {
      it('is down with a migration hint when pgvector is not installed', async () => {
        jest.spyOn(healthRepository, 'readDatabaseStatus').mockResolvedValue({ pgvector_version: null, migrations_applied: null });

        const result = await healthService.check();

        expect(result.status).toBe(HealthStatusEnum.ERROR);
        expect(result.checks.postgres.status).toBe(HealthCheckStatusEnum.DOWN);
        expect(result.checks.postgres.error).toMatch(/pnpm db:migrate/);
      });

      it('reports iterative scan as unavailable before pgvector 0.8', async () => {
        jest.spyOn(healthRepository, 'readDatabaseStatus').mockResolvedValue({ pgvector_version: '0.7.4', migrations_applied: 2 });

        const result = await healthService.check();

        expect(result.checks.postgres.details).toMatchObject({ iterative_scan: false });
      });

      it('is down with the driver message when the database is unreachable', async () => {
        jest.spyOn(healthRepository, 'readDatabaseStatus').mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:5432'));

        const result = await healthService.check();

        expect(result.checks.postgres).toMatchObject({ status: HealthCheckStatusEnum.DOWN, error: 'connect ECONNREFUSED 127.0.0.1:5432' });
      });
    });

    describe('redis', () => {
      it('is down when PING fails', async () => {
        jest.spyOn(redisService.client, 'ping').mockRejectedValue(new Error("Stream isn't writeable"));

        const result = await healthService.check();

        expect(result.status).toBe(HealthStatusEnum.ERROR);
        expect(result.checks.redis).toMatchObject({ status: HealthCheckStatusEnum.DOWN, error: "Stream isn't writeable" });
      });

      it('is down when the eviction policy may drop queued jobs', async () => {
        jest.spyOn(redisService.client, 'config').mockResolvedValue(['maxmemory-policy', 'allkeys-lru'] as never);

        const result = await healthService.check();

        expect(result.checks.redis.status).toBe(HealthCheckStatusEnum.DOWN);
        expect(result.checks.redis.error).toMatch(/noeviction/);
      });

      it('is up with an unknown policy when the CONFIG command is not allowed', async () => {
        jest.spyOn(redisService.client, 'config').mockRejectedValue(new Error('ERR unknown command'));

        const result = await healthService.check();

        expect(result.checks.redis).toMatchObject({ status: HealthCheckStatusEnum.UP, details: { maxmemory_policy: 'unknown' } });
      });
    });

    describe('ollama', () => {
      it('is skipped without a request when the configuration does not use Ollama', async () => {
        useConfig({ EMBEDDING_PROVIDER: 'openai', CHAT_PROVIDERS: ['anthropic'] });

        const result = await healthService.check();

        expect(result.status).toBe(HealthStatusEnum.OK);
        expect(result.checks.ollama.status).toBe(HealthCheckStatusEnum.SKIPPED);
        expect(fetchSpy).not.toHaveBeenCalled();
      });

      it('requires only the embedding model when Ollama is not in the chat chain', async () => {
        useConfig({ CHAT_PROVIDERS: ['anthropic'] });
        fetchSpy.mockImplementation(() => Promise.resolve(ollamaModelList([EMBEDDING_MODEL])));

        const result = await healthService.check();

        expect(result.checks.ollama).toMatchObject({ status: HealthCheckStatusEnum.UP, details: { models: [EMBEDDING_MODEL] } });
      });

      it('is down with the pull command when a configured model is missing', async () => {
        fetchSpy.mockImplementation(() => Promise.resolve(ollamaModelList([CHAT_MODEL])));

        const result = await healthService.check();

        expect(result.checks.ollama).toMatchObject({
          status: HealthCheckStatusEnum.DOWN,
          error: `models are not pulled: ollama pull ${EMBEDDING_MODEL}`,
          details: { missing: [EMBEDDING_MODEL] }
        });
      });

      it('matches a model configured without a tag against its ":latest" entry', async () => {
        useConfig({ EMBEDDING_MODEL: 'bge-m3' });
        fetchSpy.mockImplementation(() => Promise.resolve(ollamaModelList(['bge-m3:latest', CHAT_MODEL])));

        const result = await healthService.check();

        expect(result.checks.ollama.status).toBe(HealthCheckStatusEnum.UP);
      });

      it.each(['http://localhost:11434/v1', 'http://localhost:11434/v1/'])('requests the model list relative to %s', async baseURL => {
        useConfig({ OLLAMA_BASE_URL: baseURL });

        await healthService.check();

        expect((fetchSpy.mock.calls[0]?.[0] as URL).href).toBe('http://localhost:11434/v1/models');
      });

      it('is down when Ollama answers with an HTTP error', async () => {
        fetchSpy.mockImplementation(() => Promise.resolve(new Response('', { status: 500 })));

        const result = await healthService.check();

        expect(result.checks.ollama.status).toBe(HealthCheckStatusEnum.DOWN);
        expect(result.checks.ollama.error).toMatch(/HTTP 500/);
      });

      it('is down when Ollama is not running', async () => {
        fetchSpy.mockRejectedValue(new TypeError('fetch failed'));

        const result = await healthService.check();

        expect(result.checks.ollama).toMatchObject({ status: HealthCheckStatusEnum.DOWN, error: 'fetch failed' });
      });
    });
  });
});
