import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  ChatProviderEnum,
  EmbeddingProviderEnum,
  HealthCheckNameEnum,
  HealthCheckStatusEnum,
  HealthStatusEnum,
  IHealthCheckResult,
  IHealthResponse
} from '@manuals/shared';

import { EnvType } from '../../config/helpers/env.helper';
import { RedisService } from '../../redis/services/redis.service';
import { HealthRepository } from '../repositories/health.repository';

/**
 * Result of a check before its duration is measured
 */
type CheckOutcomeType = Omit<IHealthCheckResult, 'latency_ms'>;

/**
 * Wire shape of GET {OLLAMA_BASE_URL}/models (OpenAI-compatible model list)
 */
interface IOllamaModelsResponse {
  readonly data?: readonly { readonly id: string }[];
}

/**
 * pgvector from this version supports `hnsw.iterative_scan`: filtered HNSW search without lost results
 */
const ITERATIVE_SCAN_SINCE: readonly [number, number] = [0, 8];

/**
 * Redis eviction policy BullMQ requires; any other policy may silently drop queued jobs
 */
const REQUIRED_REDIS_EVICTION_POLICY = 'noeviction';

/**
 * Timeout of the Ollama model list request
 */
const OLLAMA_TIMEOUT_MS = 3_000;

/**
 * Health service
 */
@Injectable()
export class HealthService {
  /**
   * @param {RedisService} redisService
   * @param {HealthRepository} healthRepository
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly redisService: RedisService,
    private readonly healthRepository: HealthRepository,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Runs every check in parallel; the overall status is "error" when any check is "down"
   *
   * @returns {Promise<IHealthResponse>}
   */
  async check(): Promise<IHealthResponse> {
    const [postgres, redis, ollama] = await Promise.all([
      this.measure(() => this.checkPostgres()),
      this.measure(() => this.checkRedis()),
      this.measure(() => this.checkOllama())
    ]);
    const checks = {
      [HealthCheckNameEnum.POSTGRES]: postgres,
      [HealthCheckNameEnum.REDIS]: redis,
      [HealthCheckNameEnum.OLLAMA]: ollama
    };
    const anyDown = Object.values(checks).some(result => result.status === HealthCheckStatusEnum.DOWN);

    return { status: anyDown ? HealthStatusEnum.ERROR : HealthStatusEnum.OK, checks };
  }

  /**
   * Postgres is up only with the pgvector extension installed
   *
   * @returns {Promise<CheckOutcomeType>}
   */
  private async checkPostgres(): Promise<CheckOutcomeType> {
    const { pgvector_version, migrations_applied } = await this.healthRepository.readDatabaseStatus();

    if (pgvector_version === null) {
      return {
        status: HealthCheckStatusEnum.DOWN,
        error: 'pgvector extension is not installed: run `pnpm db:migrate`',
        details: { migrations_applied }
      };
    }

    return {
      status: HealthCheckStatusEnum.UP,
      details: {
        pgvector_version,
        iterative_scan: this.versionAtLeast(pgvector_version, ITERATIVE_SCAN_SINCE),
        migrations_applied
      }
    };
  }

  /**
   * Redis is up only with the eviction policy BullMQ requires; CONFIG may be disabled on managed Redis
   *
   * @returns {Promise<CheckOutcomeType>}
   */
  private async checkRedis(): Promise<CheckOutcomeType> {
    await this.redisService.client.ping();

    const policy = await this.readEvictionPolicy();

    if (policy !== undefined && policy !== REQUIRED_REDIS_EVICTION_POLICY) {
      return {
        status: HealthCheckStatusEnum.DOWN,
        error: `maxmemory-policy is "${policy}", BullMQ requires "${REQUIRED_REDIS_EVICTION_POLICY}"`,
        details: { maxmemory_policy: policy }
      };
    }

    return { status: HealthCheckStatusEnum.UP, details: { maxmemory_policy: policy ?? 'unknown' } };
  }

  /**
   * Ollama is checked only when the configuration uses it, and every configured model must be pulled
   *
   * @returns {Promise<CheckOutcomeType>}
   */
  private async checkOllama(): Promise<CheckOutcomeType> {
    const models = this.requiredOllamaModels();

    if (models.length === 0) {
      return { status: HealthCheckStatusEnum.SKIPPED, details: { reason: 'Ollama is not used by the configuration' } };
    }

    const baseURL = this.configService.get('OLLAMA_BASE_URL', { infer: true });
    const modelsURL = new URL('models', baseURL.endsWith('/') ? baseURL : `${baseURL}/`);
    const response = await fetch(modelsURL, { signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS) });

    if (!response.ok) {
      throw new Error(`GET ${modelsURL.href} returned HTTP ${response.status}`);
    }

    const body = (await response.json()) as IOllamaModelsResponse;
    const pulled = new Set((body.data ?? []).map(model => this.withDefaultTag(model.id)));
    const missing = models.filter(model => !pulled.has(this.withDefaultTag(model)));

    if (missing.length > 0) {
      const pullCommands = missing.map(model => `ollama pull ${model}`).join('; ');

      return {
        status: HealthCheckStatusEnum.DOWN,
        error: `models are not pulled: ${pullCommands}`,
        details: { base_url: baseURL, models, missing }
      };
    }

    return { status: HealthCheckStatusEnum.UP, details: { base_url: baseURL, models } };
  }

  /**
   * Models that must be pulled in Ollama for the current configuration
   *
   * @returns {string[]}
   */
  private requiredOllamaModels(): string[] {
    const models = new Set<string>();
    const chatModel = this.configService.get('OLLAMA_CHAT_MODEL', { infer: true });

    if (this.configService.get('EMBEDDING_PROVIDER', { infer: true }) === EmbeddingProviderEnum.OLLAMA) {
      models.add(this.configService.get('EMBEDDING_MODEL', { infer: true }));
    }

    if (chatModel && this.configService.get('CHAT_PROVIDERS', { infer: true }).includes(ChatProviderEnum.OLLAMA)) {
      models.add(chatModel);
    }

    return [...models];
  }

  /**
   * Reads maxmemory-policy; undefined when the CONFIG command is not allowed
   *
   * @returns {Promise<string | undefined>}
   */
  private async readEvictionPolicy(): Promise<string | undefined> {
    try {
      const reply = (await this.redisService.client.config('GET', 'maxmemory-policy')) as string[];

      return reply[1];
    } catch {
      return undefined;
    }
  }

  /**
   * Runs a check, measures it and turns a thrown error into a "down" result
   *
   * @param {() => Promise<CheckOutcomeType>} run
   *
   * @returns {Promise<IHealthCheckResult>}
   */
  private async measure(run: () => Promise<CheckOutcomeType>): Promise<IHealthCheckResult> {
    const startedAt = performance.now();
    const elapsed = (): number => Math.round(performance.now() - startedAt);

    try {
      const outcome = await run();

      return { ...outcome, latency_ms: elapsed() };
    } catch (error) {
      return {
        status: HealthCheckStatusEnum.DOWN,
        latency_ms: elapsed(),
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * Ollama lists "bge-m3:latest" for a model pulled as "bge-m3"
   *
   * @param {string} model
   *
   * @returns {string}
   */
  private withDefaultTag(model: string): string {
    return model.includes(':') ? model : `${model}:latest`;
  }

  /**
   * Compares the major and minor parts of a "major.minor.patch" version
   *
   * @param {string} version
   * @param {readonly [number, number]} minimum
   *
   * @returns {boolean}
   */
  private versionAtLeast(version: string, [major, minor]: readonly [number, number]): boolean {
    const [actualMajor = 0, actualMinor = 0] = version.split('.').map(part => +part);

    return actualMajor > major || (actualMajor === major && actualMinor >= minor);
  }
}
