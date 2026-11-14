import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';

import { AUTH_PASSWORD_RESET_TTL_MINUTES } from '@manuals/shared';

import {
  AUTH_PASSWORD_RESET_COOLDOWN_KEY_PREFIX,
  AUTH_PASSWORD_RESET_COOLDOWN_SECONDS,
  AUTH_PASSWORD_RESET_PAGE_PATH,
  AUTH_PASSWORD_RESET_TOKEN_BYTES
} from '../../../constants';
import { sha256 } from '../../../helpers/hash.helper';
import { EnvType } from '../../config/helpers/env.helper';
import { MailService } from '../../mail/services/mail.service';
import { RedisService } from '../../redis/services/redis.service';
import { normalizeEmail } from '../helpers/email.helper';
import { passwordResetMail } from '../helpers/password-reset-mail.helper';
import { PasswordResetRepository } from '../repositories/password-reset.repository';
import { UserRepository } from '../repositories/user.repository';

/**
 * Password reset links: issues a one-time link by email and redeems it. A request never tells whether the email has
 * an account: the answer is the same, and the email goes out after the answer, so neither its content nor its timing
 * gives the account away
 */
@Injectable()
export class PasswordResetService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(PasswordResetService.name);

  /**
   * @param {MailService} mailService
   * @param {RedisService} redisService
   * @param {PasswordResetRepository} passwordResetRepository
   * @param {UserRepository} userRepository
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly mailService: MailService,
    private readonly redisService: RedisService,
    private readonly passwordResetRepository: PasswordResetRepository,
    private readonly userRepository: UserRepository,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Starts sending a reset link and returns at once; the outcome is only logged
   *
   * @param {string} email
   *
   * @returns {void}
   */
  requestLink(email: string): void {
    void this.sendLink(normalizeEmail(email));
  }

  /**
   * Uses a reset link: sets the new password and signs out every session of the user
   *
   * @param {string} token
   * @param {string} passwordHash
   *
   * @returns {Promise<string | null>} id of the user, or null when the link is unknown, expired or already used
   */
  redeem(token: string, passwordHash: string): Promise<string | null> {
    return this.passwordResetRepository.resetPassword(sha256(token), passwordHash);
  }

  /**
   * Emails a new link to the account of an email, if it has one and no link went to it a moment ago. Never rejects:
   * nobody awaits it
   *
   * @param {string} email
   *
   * @returns {Promise<void>}
   */
  private async sendLink(email: string): Promise<void> {
    try {
      if (!(await this.startCooldown(email))) {
        this.logger.log('Password reset email skipped: one was sent to this address a moment ago');

        return;
      }

      const user = await this.userRepository.findByEmail(email);

      if (user === null) {
        this.logger.log('Password reset requested for an email without an account');

        return;
      }

      const token = randomBytes(AUTH_PASSWORD_RESET_TOKEN_BYTES).toString('base64url');
      const link = `${this.configService.get('WEB_URL', { infer: true })}${AUTH_PASSWORD_RESET_PAGE_PATH}${token}`;

      await this.passwordResetRepository.replace(user.id, sha256(token), AUTH_PASSWORD_RESET_TTL_MINUTES);
      await this.mailService.send(passwordResetMail(user.email, user.firstName, link));
      this.logger.log({ message: 'Password reset email sent', user_id: user.id });
    } catch (error) {
      this.logger.error(
        `Password reset email was not sent: ${error instanceof Error ? error.message : String(error)}`,
        error instanceof Error ? error.stack : undefined
      );
    }
  }

  /**
   * Starts the cooldown of an email unless it is already running. Fails open: when Redis is down the email is sent,
   * only without the protection
   *
   * @param {string} email
   *
   * @returns {Promise<boolean>} whether an email may be sent now
   */
  private async startCooldown(email: string): Promise<boolean> {
    try {
      const started = await this.redisService.client.set(
        `${AUTH_PASSWORD_RESET_COOLDOWN_KEY_PREFIX}${sha256(email)}`,
        '1',
        'EX',
        AUTH_PASSWORD_RESET_COOLDOWN_SECONDS,
        'NX'
      );

      return started !== null;
    } catch (error) {
      this.logger.warn(`Password reset cooldown is off, Redis is unavailable: ${error instanceof Error ? error.message : String(error)}`);

      return true;
    }
  }
}
