import { Module } from '@nestjs/common';

import { SessionModule } from '../session/session.module';
import { AuthController } from './controllers/auth.controller';
import { UserRepository } from './repositories/user.repository';
import { AuthService } from './services/auth.service';
import { LoginThrottleService } from './services/login-throttle.service';
import { PasswordService } from './services/password.service';

/**
 * Auth module: accounts — registration, sign-in with password hashing and the per-email sign-in lockout (Redis).
 * Session tokens and the workspace guard live in SessionModule; other modules import that one, not this
 */
@Module({
  imports: [SessionModule],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, LoginThrottleService, UserRepository]
})
export class AuthModule {}
