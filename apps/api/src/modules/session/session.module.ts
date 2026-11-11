import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

import { EnvType } from '../config/helpers/env.helper';
import { WorkspaceGuard } from './guards/workspace.guard';
import { SessionRepository } from './repositories/session.repository';
import { SessionService } from './services/session.service';

/**
 * Session module: issues and verifies session tokens and provides the guard that scopes a request to its workspace.
 * Import it in every module whose controllers use WorkspaceGuard. It needs only the JWT secret — no database, no Redis —
 * so modules that guard their routes stay usable from the CLI entry points. The algorithm is pinned on both sides, so a
 * token cannot choose how it is verified
 */
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvType, true>) => ({
        secret: configService.get('AUTH_JWT_SECRET', { infer: true }),
        signOptions: { algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] }
      })
    })
  ],
  providers: [SessionService, SessionRepository, WorkspaceGuard],
  exports: [SessionService, WorkspaceGuard]
})
export class SessionModule {}
