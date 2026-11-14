import { Injectable } from '@nestjs/common';

import { DatabaseService } from '../../database/services/database.service';

/**
 * Password reset links and the password change they allow. Only the sha256 of a token is stored; times are the
 * database's, so issuing and checking a link use one clock
 */
@Injectable()
export class PasswordResetRepository {
  /**
   * @param {DatabaseService} databaseService
   */
  constructor(private readonly databaseService: DatabaseService) {}

  /**
   * Stores a new link of a user in place of the previous one, so only the latest email works; expired links of every
   * user go in the same statement, which keeps the table small without a scheduled job
   *
   * @param {string} userId
   * @param {string} tokenHash
   * @param {number} ttlMinutes
   *
   * @returns {Promise<void>}
   */
  async replace(userId: string, tokenHash: string, ttlMinutes: number): Promise<void> {
    await this.databaseService.query(
      `WITH removed AS (DELETE FROM password_reset_tokens WHERE user_id = $1 OR expires_at <= now())
       INSERT INTO password_reset_tokens (token_hash, user_id, expires_at) VALUES ($2, $1, now() + make_interval(mins => $3))`,
      [userId, tokenHash, ttlMinutes]
    );
  }

  /**
   * Uses a link: removes it, sets the new password hash and raises the session version, which signs out every session
   * of the user, in one transaction. The DELETE locks the row, so of two requests with one token only the first wins
   *
   * @param {string} tokenHash
   * @param {string} passwordHash
   *
   * @returns {Promise<string | null>} id of the user, or null when the link is unknown, expired or already used
   */
  resetPassword(tokenHash: string, passwordHash: string): Promise<string | null> {
    return this.databaseService.transaction(async client => {
      const { rows } = await client.query<{ user_id: string }>(
        'DELETE FROM password_reset_tokens WHERE token_hash = $1 AND expires_at > now() RETURNING user_id',
        [tokenHash]
      );
      const userId = rows[0]?.user_id;

      if (userId === undefined) {
        return null;
      }

      await client.query('UPDATE users SET password_hash = $2, session_version = session_version + 1 WHERE id = $1', [
        userId,
        passwordHash
      ]);
      await client.query('DELETE FROM password_reset_tokens WHERE user_id = $1', [userId]);

      return userId;
    });
  }
}
