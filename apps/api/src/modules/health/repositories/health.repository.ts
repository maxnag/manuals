import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../database/services/database.service';
import { IDatabaseStatus } from '../interfaces/database-status.interface';

/**
 * Health repository
 */
@Injectable()
export class HealthRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Reads the pgvector version and the number of applied migrations in one round trip
   *
   * @returns {Promise<IDatabaseStatus>}
   */
  async readDatabaseStatus(): Promise<IDatabaseStatus> {
    const { rows } = await this.databaseService.query<IDatabaseStatus>(`
      SELECT
        (SELECT extversion FROM pg_extension WHERE extname = 'vector') AS pgvector_version,
        CASE WHEN to_regclass('public.schema_migrations') IS NULL THEN NULL
             ELSE (SELECT count(*)::int FROM schema_migrations) END AS migrations_applied`);

    return rows[0] ?? { pgvector_version: null, migrations_applied: null };
  }
}
