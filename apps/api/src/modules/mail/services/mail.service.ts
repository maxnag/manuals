import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type Transporter, createTransport } from 'nodemailer';

import { MAIL_TIMEOUT_MS } from '../../../constants';
import { EnvType } from '../../config/helpers/env.helper';
import { IMailMessage } from '../interfaces/mail-message.interface';

/**
 * Outgoing mail over SMTP: any provider (Brevo, Postmark, Resend, Gmail) is a host, a port and credentials in the
 * environment; in development the SMTP server is Mailpit, which keeps every message for its web UI. No connection is
 * opened until the first message
 */
@Injectable()
export class MailService implements OnModuleDestroy {
  /**
   * SMTP transport with the sender address as the default of every message
   *
   * @var {Transporter}
   */
  private readonly transporter: Transporter;

  /**
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(private readonly configService: ConfigService<EnvType, true>) {
    const user = this.configService.get('SMTP_USER', { infer: true });

    this.transporter = createTransport(
      {
        host: this.configService.get('SMTP_HOST', { infer: true }),
        port: this.configService.get('SMTP_PORT', { infer: true }),
        secure: this.configService.get('SMTP_SECURE', { infer: true }),
        requireTLS: this.configService.get('SMTP_REQUIRE_TLS', { infer: true }),
        auth: user === undefined ? undefined : { user, pass: this.configService.get('SMTP_PASSWORD', { infer: true }) },
        connectionTimeout: MAIL_TIMEOUT_MS,
        greetingTimeout: MAIL_TIMEOUT_MS,
        socketTimeout: MAIL_TIMEOUT_MS
      },
      { from: this.configService.get('MAIL_FROM', { infer: true }) }
    );
  }

  /**
   * Sends one email
   *
   * @param {IMailMessage} message
   *
   * @throws {Error} If the SMTP server cannot be reached or refuses the message
   *
   * @returns {Promise<void>}
   */
  async send(message: IMailMessage): Promise<void> {
    await this.transporter.sendMail(message);
  }

  /**
   * Closes the SMTP connections on shutdown
   *
   * @returns {void}
   */
  onModuleDestroy(): void {
    this.transporter.close();
  }
}
