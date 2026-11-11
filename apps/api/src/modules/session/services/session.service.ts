import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';

import { APIErrorCodeEnum, SessionKindEnum } from '@manuals/shared';

import { AUTH_SECONDS_PER_DAY } from '../../../constants';
import { EnvType } from '../../config/helpers/env.helper';
import { IAuthContext } from '../interfaces/auth-context.interface';
import { ISessionToken } from '../interfaces/session-token.interface';
import { SessionRepository } from '../repositories/session.repository';

/**
 * Claims of a session token; a token signed by us but of another shape is rejected too
 */
const TOKEN_CLAIMS = z.object({
  sub: z.uuid(),
  workspace_id: z.uuid(),
  kind: z.enum(SessionKindEnum),
  exp: z.number()
});

/**
 * Sessions: issues signed tokens and turns a token back into the auth context of a request. A token is stateless, so
 * a valid signature alone would outlive its account: every verification also checks that the account still exists
 */
@Injectable()
export class SessionService {
  /**
   * @param {JwtService} jwtService
   * @param {SessionRepository} sessionRepository
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly jwtService: JwtService,
    private readonly sessionRepository: SessionRepository,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Issues a token for a user's workspace, valid for AUTH_SESSION_TTL_DAYS
   *
   * @param {string} userId
   * @param {string} workspaceId
   *
   * @returns {Promise<ISessionToken>}
   */
  async issue(userId: string, workspaceId: string): Promise<ISessionToken> {
    const token = await this.jwtService.signAsync(
      { workspace_id: workspaceId, kind: SessionKindEnum.USER },
      { subject: userId, expiresIn: this.configService.get('AUTH_SESSION_TTL_DAYS', { infer: true }) * AUTH_SECONDS_PER_DAY }
    );
    const { exp } = TOKEN_CLAIMS.parse(this.jwtService.decode(token));

    return { token, expiresAt: new Date(exp * 1000).toISOString() };
  }

  /**
   * Verifies a token: signature, expiry, claims, and that its user still owns its workspace
   *
   * @param {string | undefined} token
   *
   * @throws {UnauthorizedException} If the token is missing, forged, expired, of an unknown shape, or its account is gone
   *
   * @returns {Promise<IAuthContext>}
   */
  async verify(token: string | undefined): Promise<IAuthContext> {
    let claims: unknown = null;

    try {
      claims = token === undefined ? null : await this.jwtService.verifyAsync<object>(token);
    } catch {
      claims = null;
    }

    const parsed = TOKEN_CLAIMS.safeParse(claims);

    if (!parsed.success || !(await this.sessionRepository.isActive(parsed.data.sub, parsed.data.workspace_id))) {
      throw new UnauthorizedException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: APIErrorCodeEnum.INVALID_SESSION,
        message: 'Missing, invalid or expired session token: sign in with POST /api/auth/login'
      });
    }

    return { subject: parsed.data.sub, workspaceId: parsed.data.workspace_id, kind: parsed.data.kind };
  }
}
