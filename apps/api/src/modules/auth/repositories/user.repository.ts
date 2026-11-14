import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../database/services/database.service';
import { IUserRecord, NewUserType } from '../interfaces/user.interface';

/**
 * Row of a user joined with the workspace it owns
 */
interface IUserRow {
  /**
   * User id
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * Sign-in email, lower-cased
   *
   * @var {string}
   */
  readonly email: string;

  /**
   * First name as entered
   *
   * @var {string}
   */
  readonly first_name: string;

  /**
   * Last name as entered
   *
   * @var {string}
   */
  readonly last_name: string;

  /**
   * PHC string of argon2id
   *
   * @var {string}
   */
  readonly password_hash: string;

  /**
   * Workspace the user owns
   *
   * @var {string}
   */
  readonly workspace_id: string;

  /**
   * Version every session token of the user must carry
   *
   * @var {number}
   */
  readonly session_version: number;
}

/**
 * Columns of IUserRow, for every query that reads a user
 */
const USER_COLUMNS = 'u.id, u.email, u.first_name, u.last_name, u.password_hash, u.session_version, w.id AS workspace_id';

/**
 * Maps a row to the record
 *
 * @param {IUserRow} row
 *
 * @returns {IUserRecord}
 */
const toRecord = (row: IUserRow): IUserRecord => ({
  id: row.id,
  email: row.email,
  firstName: row.first_name,
  lastName: row.last_name,
  passwordHash: row.password_hash,
  workspaceId: row.workspace_id,
  sessionVersion: row.session_version
});

/**
 * User repository: an account and the one workspace it owns are created together and read together
 */
@Injectable()
export class UserRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Creates the user and its empty workspace in one transaction
   *
   * @param {NewUserType} user
   *
   * @returns {Promise<IUserRecord | null>} null when the email already has an account
   */
  create(user: NewUserType): Promise<IUserRecord | null> {
    return this.databaseService.transaction(async client => {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO users (email, first_name, last_name, password_hash) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING
         RETURNING id`,
        [user.email, user.firstName, user.lastName, user.passwordHash]
      );
      const id = rows[0]?.id;

      if (id === undefined) {
        return null;
      }

      const workspace = await client.query<{ id: string }>('INSERT INTO workspaces (user_id) VALUES ($1) RETURNING id', [id]);

      return { ...user, id, workspaceId: workspace.rows[0]?.id as string, sessionVersion: 0 };
    });
  }

  /**
   * Finds a user by the lower-cased email
   *
   * @param {string} email
   *
   * @returns {Promise<IUserRecord | null>}
   */
  async findByEmail(email: string): Promise<IUserRecord | null> {
    const { rows } = await this.databaseService.query<IUserRow>(
      `SELECT ${USER_COLUMNS} FROM users u JOIN workspaces w ON w.user_id = u.id WHERE u.email = $1`,
      [email]
    );

    return rows[0] ? toRecord(rows[0]) : null;
  }

  /**
   * Finds a user by id
   *
   * @param {string} id
   *
   * @returns {Promise<IUserRecord | null>}
   */
  async findById(id: string): Promise<IUserRecord | null> {
    const { rows } = await this.databaseService.query<IUserRow>(
      `SELECT ${USER_COLUMNS} FROM users u JOIN workspaces w ON w.user_id = u.id WHERE u.id = $1`,
      [id]
    );

    return rows[0] ? toRecord(rows[0]) : null;
  }
}
