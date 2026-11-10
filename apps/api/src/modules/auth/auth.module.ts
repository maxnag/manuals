import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';

import { EnvType } from '../config/helpers/env.helper';
import { SessionsController } from './controllers/sessions.controller';
import { WorkspaceGuard } from './guards/workspace.guard';
import { WorkspaceRepository } from './repositories/workspace.repository';
import { SessionService } from './services/session.service';

/**
 * Auth module: sessions and the guard that scopes a request to its workspace. Import it in every module whose
 * controllers use WorkspaceGuard. The algorithm is pinned on both sides, so a token cannot choose how it is verified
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
  controllers: [SessionsController],
  providers: [SessionService, WorkspaceRepository, WorkspaceGuard],
  exports: [SessionService, WorkspaceGuard]
})
export class AuthModule {}
