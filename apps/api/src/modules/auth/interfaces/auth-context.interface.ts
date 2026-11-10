import { Request } from 'express';

import { SessionKindEnum } from '@manuals/shared';

/**
 * Who makes the request and which workspace it may touch. Controllers depend only on this: how it was established
 * (an anonymous session token today, a user account or an external identity provider later) is the guard's business
 */
export interface IAuthContext {
  /**
   * Session subject: the workspace for an anonymous session, the user for an account
   *
   * @var {string}
   */
  readonly subject: string;

  /**
   * Workspace every query of the request is scoped to
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Kind of the session
   *
   * @var {SessionKindEnum}
   */
  readonly kind: SessionKindEnum;
}

/**
 * HTTP request after WorkspaceGuard has authenticated it
 */
export interface IAuthenticatedRequest extends Request {
  /**
   * Set by WorkspaceGuard
   *
   * @var {IAuthContext}
   */
  auth?: IAuthContext;
}
