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
   * Whether the workspace of a token still exists and belongs to the user of the token, and the token was issued after
   * the last password reset of the user. Deleting a user deletes its workspace (ON DELETE CASCADE), so one lookup by
   * the primary keys answers for all of it
   *
   * @param {string} userId
   * @param {string} workspaceId
   * @param {number} sessionVersion
   *
   * @returns {Promise<boolean>}
   */
  async isActive(userId: string, workspaceId: string, sessionVersion: number): Promise<boolean> {
    const { rows } = await this.databaseService.query(
      'SELECT 1 FROM workspaces w JOIN users u ON u.id = w.user_id WHERE w.id = $1 AND u.id = $2 AND u.session_version = $3',
      [workspaceId, userId, sessionVersion]
    );

    return rows.length === 1;
  }
}
