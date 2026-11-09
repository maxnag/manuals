import { Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

import { EnvType } from '../../config/helpers/env.helper';

/**
 * Shared Redis client for health checks and small utilities; queues open their own connections
 */
@Injectable()
export class RedisService implements OnModuleInit, OnApplicationShutdown {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(RedisService.name);

  /**
   * Set after the first connection error of an outage; ioredis reconnects forever and would log every attempt
   *
   * @var {boolean}
   */
  private outageReported = false;

  /**
   * Redis client; fails fast instead of queueing commands while disconnected, so health checks never hang
   *
   * @var {Redis}
   */
  readonly client: Redis;

  /**
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(private readonly configService: ConfigService<EnvType, true>) {
    this.client = new Redis(this.configService.get('REDIS_URL', { infer: true }), {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1
    });
    this.client.on('error', (error: Error) => this.reportOutage(error));
    this.client.on('ready', () => {
      this.outageReported = false;
    });
  }

  /**
   * Connects on startup; a failure is reported by the error handler and the API starts anyway
   *
   * @returns {Promise<void>}
   */
  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
    } catch {
      this.logger.debug('Initial Redis connection failed; reconnecting in the background');
    }
  }

  /**
   * Drops the connection without waiting for pending replies
   *
   * @returns {void}
   */
  onApplicationShutdown(): void {
    this.client.disconnect();
  }

  /**
   * Logs the first error of an outage
   *
   * @param {Error} error
   *
   * @returns {void}
   */
  private reportOutage(error: Error): void {
    if (this.outageReported) {
      return;
    }

    this.outageReported = true;
    this.logger.warn(`Redis connection error: ${error.message}`);
  }
}
