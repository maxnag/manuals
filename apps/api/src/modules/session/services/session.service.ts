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
 * Claims of a session token; a token signed by us but of another shape is rejected too. A token issued before session
 * versions existed has version 0, the version every account started with
 */
const TOKEN_CLAIMS = z.object({
  sub: z.uuid(),
  workspace_id: z.uuid(),
  kind: z.enum(SessionKindEnum),
  session_version: z.number().int().min(0).default(0),
  exp: z.number()
});

/**
 * Sessions: issues signed tokens and turns a token back into the auth context of a request. A token is stateless, so
 * a valid signature alone would outlive its account and its password: every verification also checks that the account
 * still exists and that the session version of the token is the account's current one, which a password reset raises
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
   * @param {number} sessionVersion
   *
   * @returns {Promise<ISessionToken>}
   */
  async issue(userId: string, workspaceId: string, sessionVersion: number): Promise<ISessionToken> {
    const token = await this.jwtService.signAsync(
      { workspace_id: workspaceId, kind: SessionKindEnum.USER, session_version: sessionVersion },
      { subject: userId, expiresIn: this.configService.get('AUTH_SESSION_TTL_DAYS', { infer: true }) * AUTH_SECONDS_PER_DAY }
    );
    const { exp } = TOKEN_CLAIMS.parse(this.jwtService.decode(token));

    return { token, expiresAt: new Date(exp * 1000).toISOString() };
  }

  /**
   * Verifies a token: signature, expiry, claims, that its user still owns its workspace and has not reset the
   * password since the token was issued
   *
   * @param {string | undefined} token
   *
   * @throws {UnauthorizedException} If the token is missing, forged, expired, of an unknown shape, its account is gone,
   * or the password was reset after it was issued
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

    if (
      !parsed.success ||
      !(await this.sessionRepository.isActive(parsed.data.sub, parsed.data.workspace_id, parsed.data.session_version))
    ) {
      throw new UnauthorizedException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: APIErrorCodeEnum.INVALID_SESSION,
        message: 'Missing, invalid or expired session token: sign in with POST /api/auth/login'
      });
    }

    return { subject: parsed.data.sub, workspaceId: parsed.data.workspace_id, kind: parsed.data.kind };
  }
}
