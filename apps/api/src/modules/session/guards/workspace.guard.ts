import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';

import { AUTH_TOKEN_TYPE } from '../../../constants';
import { IAuthenticatedRequest } from '../interfaces/auth-context.interface';
import { SessionService } from '../services/session.service';

/**
 * Lets a request through only with a valid "Authorization: Bearer <token>" and attaches its auth context,
 * which carries the workspace every query of the request is scoped to
 */
@Injectable()
export class WorkspaceGuard implements CanActivate {
  /**
   * @param {SessionService} sessionService
   */
  constructor(private readonly sessionService: SessionService) {}

  /**
   * Authenticates the request
   *
   * @param {ExecutionContext} context
   *
   * @throws {UnauthorizedException} If the token is missing, forged or expired
   *
   * @returns {Promise<boolean>}
   */
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<IAuthenticatedRequest>();
    const [type, token] = request.headers.authorization?.split(' ') ?? [];

    request.auth = await this.sessionService.verify(type === AUTH_TOKEN_TYPE ? token : undefined);

    return true;
  }
}
