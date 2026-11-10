import { ExecutionContext, createParamDecorator } from '@nestjs/common';

import { IAuthenticatedRequest } from '../interfaces/auth-context.interface';

/**
 * Workspace of the authenticated request; the handler must be behind WorkspaceGuard
 *
 * @throws {Error} If the request was not authenticated: WorkspaceGuard is missing on the route
 */
export const WorkspaceId = createParamDecorator((_data: unknown, context: ExecutionContext): string => {
  const { auth } = context.switchToHttp().getRequest<IAuthenticatedRequest>();

  if (auth === undefined) {
    throw new Error('@WorkspaceId() needs WorkspaceGuard on the route');
  }

  return auth.workspaceId;
});
