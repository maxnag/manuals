import { Module } from '@nestjs/common';

import { MailService } from './services/mail.service';

/**
 * Mail module: outgoing email over SMTP
 */
@Module({
  providers: [MailService],
  exports: [MailService]
})
export class MailModule {}
