import { HealthCheckNameEnum, HealthCheckStatusEnum, HealthStatusEnum } from '../enums';

/**
 * Result of one infrastructure check
 */
export interface IHealthCheckResult {
  /**
   * State of the check
   *
   * @var {HealthCheckStatusEnum}
   */
  readonly status: HealthCheckStatusEnum;

  /**
   * Duration of the check in milliseconds
   *
   * @var {number}
   */
  readonly latency_ms?: number;

  /**
   * Check-specific facts, e.g. the pgvector version or the list of missing models
   *
   * @var {Record<string, unknown>}
   */
  readonly details?: Readonly<Record<string, unknown>>;

  /**
   * Human-readable reason when the status is "down"
   *
   * @var {string}
   */
  readonly error?: string;
}

/**
 * Response of GET /api/health
 */
export interface IHealthResponse {
  /**
   * "ok" only when no check is "down"
   *
   * @var {HealthStatusEnum}
   */
  readonly status: HealthStatusEnum;

  /**
   * Version of the running API, "major.minor.patch": the deploy tag without its "v"
   *
   * @var {string}
   */
  readonly version: string;

  /**
   * Result of every check
   *
   * @var {Record<HealthCheckNameEnum, IHealthCheckResult>}
   */
  readonly checks: Readonly<Record<HealthCheckNameEnum, IHealthCheckResult>>;
}
