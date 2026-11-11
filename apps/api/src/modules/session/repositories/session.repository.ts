import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../database/services/database.service';

/**
 * What a valid session token still has to match in the database
 */
@Injectable()
export class SessionRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Whether the workspace of a token still exists and belongs to the user of the token. Deleting a user deletes
   * its workspace (ON DELETE CASCADE), so one lookup by the primary key answers for both
   *
   * @param {string} userId
   * @param {string} workspaceId
   *
   * @returns {Promise<boolean>}
   */
  async isActive(userId: string, workspaceId: string): Promise<boolean> {
    const { rows } = await this.databaseService.query('SELECT 1 FROM workspaces WHERE id = $1 AND user_id = $2', [workspaceId, userId]);

    return rows.length === 1;
  }
}
