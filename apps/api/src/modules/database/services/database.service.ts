import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ClientBase, Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { registerTypes } from 'pgvector/pg';

import { EnvType } from '../../config/helpers/env.helper';

/**
 * Owner of the node-postgres connection pool. Plain SQL without an ORM, so vector search stays
 * a visible query with `<=>` and the expression indexes it relies on
 */
@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(DatabaseService.name);

  /**
   * Set after the first "pgvector types are not registered" warning, so it is logged once
   *
   * @var {boolean}
   */
  private missingVectorTypeReported = false;

  /**
   * Connection pool; every new connection registers the pgvector types before it is handed out
   *
   * @var {Pool}
   */
  readonly pool: Pool;

  /**
   * pg-pool awaits `onConnect` before handing the client out, although @types/pg declares it as returning void
   *
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(private readonly configService: ConfigService<EnvType, true>) {
    this.pool = new Pool({
      connectionString: this.configService.get('DATABASE_URL', { infer: true }),
      max: 10,
      connectionTimeoutMillis: 3_000,
      // eslint-disable-next-line @typescript-eslint/no-misused-promises
      onConnect: (client: ClientBase) => this.registerVectorTypes(client)
    });
    this.pool.on('error', (error: Error) => this.logger.error(`Idle client error: ${error.message}`, error.stack));
  }

  /**
   * Runs one parameterised query on a pooled connection
   *
   * @param {string} text
   * @param {unknown[]} params
   *
   * @template T
   *
   * @returns {Promise<QueryResult<T>>}
   */
  query<T extends QueryResultRow>(text: string, params?: unknown[]): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  /**
   * Runs the work on one dedicated connection inside BEGIN / COMMIT; any error rolls back and is rethrown
   *
   * @param {(client: PoolClient) => Promise<T>} work
   *
   * @template T
   *
   * @throws {Error} The error of the work, after the rollback
   *
   * @returns {Promise<T>}
   */
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const result = await work(client);

      await client.query('COMMIT');

      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Closes every pooled connection
   *
   * @returns {Promise<void>}
   */
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }

  /**
   * Teaches a connection to parse and serialize `vector`. Tolerant on purpose: before the migrations
   * the extension does not exist, and the API still starts so that the health check can say what is missing
   *
   * @param {ClientBase} client
   *
   * @returns {Promise<void>}
   */
  private async registerVectorTypes(client: ClientBase): Promise<void> {
    try {
      await registerTypes(client);
    } catch {
      if (!this.missingVectorTypeReported) {
        this.missingVectorTypeReported = true;
        this.logger.warn('pgvector types are not registered: run `pnpm db:migrate`');
      }
    }
  }
}
