import { Injectable, Logger } from '@nestjs/common';

import { AUTH_LOGIN_FAILURES_KEY_PREFIX, AUTH_LOGIN_LOCK_SECONDS, AUTH_LOGIN_MAX_FAILURES } from '../../../constants';
import { sha256 } from '../../../helpers/hash.helper';
import { RedisService } from '../../redis/services/redis.service';

/**
 * Brute-force protection of sign-in: counts failed attempts per email in Redis and locks the email after too many.
 * Keyed by email, not by IP: every browser request reaches the API from the web server, so the API sees one IP for
 * all users. Shared by every API instance through Redis. Fails open: when Redis is down sign-in still works,
 * only unprotected
 */
@Injectable()
export class LoginThrottleService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(LoginThrottleService.name);

  /**
   * @param {RedisService} redisService
   */
  constructor(private readonly redisService: RedisService) {}

  /**
   * Whether the email is locked after too many failures
   *
   * @param {string} email
   *
   * @returns {Promise<boolean>}
   */
  async isLocked(email: string): Promise<boolean> {
    try {
      const failures = await this.redisService.client.get(this.key(email));

      return +(failures ?? 0) >= AUTH_LOGIN_MAX_FAILURES;
    } catch (error) {
      this.reportUnavailable(error);

      return false;
    }
  }

  /**
   * Counts a failed attempt; the window starts with the first failure and is extended by every next one
   *
   * @param {string} email
   *
   * @returns {Promise<void>}
   */
  async recordFailure(email: string): Promise<void> {
    try {
      await this.redisService.client.multi().incr(this.key(email)).expire(this.key(email), AUTH_LOGIN_LOCK_SECONDS).exec();
    } catch (error) {
      this.reportUnavailable(error);
    }
  }

  /**
   * Forgets the failures after a successful sign-in
   *
   * @param {string} email
   *
   * @returns {Promise<void>}
   */
  async reset(email: string): Promise<void> {
    try {
      await this.redisService.client.del(this.key(email));
    } catch (error) {
      this.reportUnavailable(error);
    }
  }

  /**
   * Redis key of the failure counter of an email
   *
   * @param {string} email
   *
   * @returns {string}
   */
  private key(email: string): string {
    return `${AUTH_LOGIN_FAILURES_KEY_PREFIX}${sha256(email)}`;
  }

  /**
   * Logs that sign-in runs without brute-force protection
   *
   * @param {unknown} error
   *
   * @returns {void}
   */
  private reportUnavailable(error: unknown): void {
    this.logger.warn(`Sign-in throttling is off, Redis is unavailable: ${error instanceof Error ? error.message : String(error)}`);
  }
}
