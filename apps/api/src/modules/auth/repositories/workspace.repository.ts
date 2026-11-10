import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../database/services/database.service';

/**
 * Workspace repository: the isolation boundary of every document
 */
@Injectable()
export class WorkspaceRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Creates an empty workspace
   *
   * @returns {Promise<string>} Workspace id
   */
  async create(): Promise<string> {
    const { rows } = await this.databaseService.query<{ id: string }>('INSERT INTO workspaces DEFAULT VALUES RETURNING id');

    return rows[0]?.id as string;
  }
}
