import { Module } from '@nestjs/common';

import { MailModule } from '../mail/mail.module';
import { SessionModule } from '../session/session.module';
import { AuthController } from './controllers/auth.controller';
import { PasswordResetRepository } from './repositories/password-reset.repository';
import { UserRepository } from './repositories/user.repository';
import { AuthService } from './services/auth.service';
import { LoginThrottleService } from './services/login-throttle.service';
import { PasswordResetService } from './services/password-reset.service';
import { PasswordService } from './services/password.service';

/**
 * Auth module: accounts — registration, sign-in with password hashing and the per-email sign-in lockout (Redis),
 * password reset by an emailed link.
 * Session tokens and the workspace guard live in SessionModule; other modules import that one, not this
 */
@Module({
  imports: [SessionModule, MailModule],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, LoginThrottleService, PasswordResetService, UserRepository, PasswordResetRepository]
})
export class AuthModule {}
