import { createMock } from '@golevelup/ts-jest';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { SessionKindEnum } from '@manuals/shared';

import { IAuthenticatedRequest } from '../interfaces/auth-context.interface';
import { SessionService } from '../services/session.service';
import { WorkspaceGuard } from './workspace.guard';

const AUTH = { subject: 'user-1', workspaceId: 'workspace-1', kind: SessionKindEnum.USER };

/**
 * Execution context of an HTTP request with the given Authorization header
 *
 * @param {string | undefined} authorization
 *
 * @returns {{ context: ExecutionContext; request: IAuthenticatedRequest }}
 */
const httpContext = (authorization: string | undefined): { context: ExecutionContext; request: IAuthenticatedRequest } => {
  const request = { headers: { authorization } } as IAuthenticatedRequest;
  const context = createMock<ExecutionContext>({ switchToHttp: () => ({ getRequest: () => request }) });

  return { context, request };
};

describe('WorkspaceGuard (unit)', () => {
  let moduleFixture: TestingModule;
  let workspaceGuard: WorkspaceGuard;
  let sessionService: SessionService;

  beforeEach(async () => {
    sessionService = createMock<SessionService>();

    moduleFixture = await Test.createTestingModule({
      providers: [WorkspaceGuard, { provide: SessionService, useValue: sessionService }]
    }).compile();

    workspaceGuard = moduleFixture.get<WorkspaceGuard>(WorkspaceGuard);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(workspaceGuard).toBeDefined();
  });

  it('lets a valid bearer token through and attaches its auth context', async () => {
    const verifySpy = jest.spyOn(sessionService, 'verify').mockResolvedValue(AUTH);
    const { context, request } = httpContext('Bearer token-1');

    await expect(workspaceGuard.canActivate(context)).resolves.toBe(true);
    expect(verifySpy).toHaveBeenCalledWith('token-1');
    expect(request.auth).toEqual(AUTH);
  });

  it.each([
    ['no header', undefined],
    ['another scheme', 'Basic dXNlcjpwYXNz']
  ])('passes no token on for %s, so verification refuses it', async (_name, header) => {
    const verifySpy = jest.spyOn(sessionService, 'verify').mockRejectedValue(new UnauthorizedException());

    await expect(workspaceGuard.canActivate(httpContext(header).context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(verifySpy).toHaveBeenCalledWith(undefined);
  });
});
