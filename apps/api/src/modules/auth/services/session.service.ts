import { HttpStatus, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';

import { APIErrorCodeEnum, ISessionResponse, SessionKindEnum } from '@manuals/shared';

import { AUTH_SECONDS_PER_DAY } from '../../../constants';
import { EnvType } from '../../config/helpers/env.helper';
import { IAuthContext } from '../interfaces/auth-context.interface';
import { WorkspaceRepository } from '../repositories/workspace.repository';

/**
 * Claims of a session token; a token signed by us but of another shape is rejected too
 */
const TOKEN_CLAIMS = z.object({
  sub: z.string().min(1),
  workspace_id: z.uuid(),
  kind: z.enum(SessionKindEnum),
  exp: z.number()
});

/**
 * Sessions: issues signed tokens and turns a token back into the auth context of a request
 */
@Injectable()
export class SessionService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(SessionService.name);

  /**
   * @param {WorkspaceRepository} workspaceRepository
   * @param {JwtService} jwtService
   * @param {ConfigService<EnvType, true>} configService
   */
  constructor(
    private readonly workspaceRepository: WorkspaceRepository,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<EnvType, true>
  ) {}

  /**
   * Creates an anonymous session: a new empty workspace and a token for it
   *
   * @returns {Promise<ISessionResponse>}
   */
  async create(): Promise<ISessionResponse> {
    const workspaceId = await this.workspaceRepository.create();
    const token = await this.jwtService.signAsync(
      { workspace_id: workspaceId, kind: SessionKindEnum.ANONYMOUS },
      { subject: workspaceId, expiresIn: this.configService.get('AUTH_SESSION_TTL_DAYS', { infer: true }) * AUTH_SECONDS_PER_DAY }
    );
    const { exp } = TOKEN_CLAIMS.parse(this.jwtService.decode(token));

    this.logger.log({ message: 'Anonymous session created', workspace_id: workspaceId });

    return { token, workspace_id: workspaceId, expires_at: new Date(exp * 1000).toISOString() };
  }

  /**
   * Verifies a token: signature, expiry and claims
   *
   * @param {string | undefined} token
   *
   * @throws {UnauthorizedException} If the token is missing, forged, expired or of an unknown shape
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

    if (!parsed.success) {
      throw new UnauthorizedException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: APIErrorCodeEnum.INVALID_SESSION,
        message: 'Missing, invalid or expired session token: create one with POST /api/sessions'
      });
    }

    return { subject: parsed.data.sub, workspaceId: parsed.data.workspace_id, kind: parsed.data.kind };
  }
}
