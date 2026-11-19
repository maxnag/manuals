import { createMock } from '@golevelup/ts-jest';
import { ExecutionContext } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import type { HttpArgumentsHost } from '@nestjs/common/interfaces';

import { SessionKindEnum } from '@manuals/shared';

import { IAuthenticatedRequest } from '../interfaces/auth-context.interface';
import { WorkspaceId } from './workspace-id.decorator';

/**
 * Factory Nest calls to resolve a parameter decorated with @WorkspaceId()
 */
type ParamFactoryType = (data: unknown, context: ExecutionContext) => unknown;

/**
 * Controller whose handler takes the decorated parameter
 */
class TestController {
  /**
   * Handler with the decorated parameter
   *
   * @param {string} _value
   *
   * @returns {void}
   */
  handle(@WorkspaceId() _value: string): void {}
}

/**
 * The factory Nest registered for the decorated parameter
 */
const factory = (): ParamFactoryType => {
  const metadata = Reflect.getMetadata(ROUTE_ARGS_METADATA, TestController, 'handle') as Record<string, { factory: ParamFactoryType }>;
  const [argument] = Object.values(metadata);

  if (argument === undefined) {
    throw new Error('@WorkspaceId() registered no parameter');
  }

  return argument.factory;
};

/**
 * Execution context of an HTTP request that WorkspaceGuard authenticated, or did not
 */
const contextOf = (auth: IAuthenticatedRequest['auth']): ExecutionContext =>
  createMock<ExecutionContext>({
    switchToHttp: () => createMock<HttpArgumentsHost>({ getRequest: () => ({ auth }) })
  });

describe('WorkspaceId (unit)', () => {
  it('should be defined', () => {
    expect(WorkspaceId).toBeDefined();
  });

  it('resolves to the workspaceId of the session WorkspaceGuard verified', () => {
    const auth = { subject: 'user-1', workspaceId: 'workspace-1', kind: SessionKindEnum.USER };

    expect(factory()(undefined, contextOf(auth))).toBe(auth.workspaceId);
  });

  it('refuses a route without WorkspaceGuard, instead of resolving to undefined', () => {
    expect(() => factory()(undefined, contextOf(undefined))).toThrow('@WorkspaceId() needs WorkspaceGuard on the route');
  });
});
