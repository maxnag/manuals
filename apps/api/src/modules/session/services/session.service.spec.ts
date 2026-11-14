import { createMock } from '@golevelup/ts-jest';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';

import { SessionKindEnum } from '@manuals/shared';

import { SessionRepository } from '../repositories/session.repository';
import { SessionService } from './session.service';

const SECRET = 'a-unit-test-secret-of-at-least-thirty-two-characters';
const USER_ID = '3f2b8c1e-0000-4000-8000-000000000001';
const WORKSPACE_ID = '3f2b8c1e-0000-4000-8000-000000000002';
const TTL_DAYS = 30;

describe('SessionService (unit)', () => {
  let moduleFixture: TestingModule;
  let sessionService: SessionService;
  let jwtService: JwtService;
  let sessionRepository: SessionRepository;

  beforeEach(async () => {
    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'AUTH_SESSION_TTL_DAYS' ? TTL_DAYS : undefined));

    moduleFixture = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: SECRET, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } })],
      providers: [
        SessionService,
        { provide: SessionRepository, useValue: createMock<SessionRepository>({ isActive: () => Promise.resolve(true) }) },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    sessionService = moduleFixture.get<SessionService>(SessionService);
    jwtService = moduleFixture.get<JwtService>(JwtService);
    sessionRepository = moduleFixture.get(SessionRepository);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(sessionService).toBeDefined();
  });

  describe('issue()', () => {
    it('signs a user token for the workspace, valid for AUTH_SESSION_TTL_DAYS', async () => {
      const { token, expiresAt } = await sessionService.issue(USER_ID, WORKSPACE_ID, 0);
      const claims = jwtService.decode<{ sub: string; workspace_id: string; kind: string; iat: number; exp: number }>(token);

      expect(claims).toEqual(expect.objectContaining({ sub: USER_ID, workspace_id: WORKSPACE_ID, kind: SessionKindEnum.USER }));
      expect(claims.exp - claims.iat).toBe(TTL_DAYS * 86_400);
      expect(expiresAt).toBe(new Date(claims.exp * 1000).toISOString());
    });

    it('carries the session version of the account, so raising it ends the token', async () => {
      const { token } = await sessionService.issue(USER_ID, WORKSPACE_ID, 3);

      expect(jwtService.decode<{ session_version: number }>(token).session_version).toBe(3);
    });

    it('issues a token that verify() turns back into the auth context', async () => {
      const { token } = await sessionService.issue(USER_ID, WORKSPACE_ID, 0);

      await expect(sessionService.verify(token)).resolves.toEqual({
        subject: USER_ID,
        workspaceId: WORKSPACE_ID,
        kind: SessionKindEnum.USER
      });
    });
  });

  describe('verify()', () => {
    const sign = (payload: object, secret = SECRET, expiresIn = 3600): string =>
      new JwtService({ secret, signOptions: { algorithm: 'HS256', expiresIn } }).sign(payload);

    it.each([
      ['no token', undefined],
      ['garbage', 'not.a.token'],
      ['a token signed with another secret', sign({ sub: USER_ID, workspace_id: WORKSPACE_ID, kind: 'user' }, 'x'.repeat(40))],
      ['an expired token', sign({ sub: USER_ID, workspace_id: WORKSPACE_ID, kind: 'user' }, SECRET, -10)],
      [
        'an anonymous session token, a kind that no longer exists',
        sign({ sub: WORKSPACE_ID, workspace_id: WORKSPACE_ID, kind: 'anonymous' })
      ],
      ['a subject that is not a user id', sign({ sub: 'admin', workspace_id: WORKSPACE_ID, kind: 'user' })],
      ['a token without a workspace', sign({ sub: USER_ID, kind: 'user' })]
    ])('refuses %s with 401 invalid_session', async (_name, token) => {
      const verification = sessionService.verify(token);

      await expect(verification).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(verification).rejects.toMatchObject({ response: { code: 'invalid_session' } });
    });

    it('refuses a valid token whose account is gone with 401 invalid_session: a signature alone does not make a session', async () => {
      const isActiveSpy = jest.spyOn(sessionRepository, 'isActive').mockResolvedValue(false);
      const verification = sessionService.verify(sign({ sub: USER_ID, workspace_id: WORKSPACE_ID, kind: 'user' }));

      await expect(verification).rejects.toMatchObject({ response: { code: 'invalid_session' } });
      expect(isActiveSpy).toHaveBeenCalledWith(USER_ID, WORKSPACE_ID, 0);
    });

    it('asks whether the account is still at the session version of the token', async () => {
      const isActiveSpy = jest.spyOn(sessionRepository, 'isActive');

      await sessionService.verify(sign({ sub: USER_ID, workspace_id: WORKSPACE_ID, kind: 'user', session_version: 2 }));

      expect(isActiveSpy).toHaveBeenCalledWith(USER_ID, WORKSPACE_ID, 2);
    });

    it('takes a token issued before session versions existed as version 0: a deploy signs nobody out', async () => {
      const isActiveSpy = jest.spyOn(sessionRepository, 'isActive');

      await expect(sessionService.verify(sign({ sub: USER_ID, workspace_id: WORKSPACE_ID, kind: 'user' }))).resolves.toEqual(
        expect.objectContaining({ subject: USER_ID })
      );
      expect(isActiveSpy).toHaveBeenCalledWith(USER_ID, WORKSPACE_ID, 0);
    });

    it.each([
      ['negative', -1],
      ['fractional', 1.5],
      ['a string', '1']
    ])('refuses a %s session version with 401 without asking the database', async (_name, version) => {
      const isActiveSpy = jest.spyOn(sessionRepository, 'isActive');

      await expect(
        sessionService.verify(sign({ sub: USER_ID, workspace_id: WORKSPACE_ID, kind: 'user', session_version: version }))
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(isActiveSpy).not.toHaveBeenCalled();
    });

    it('does not ask the database about a token that fails its signature', async () => {
      const isActiveSpy = jest.spyOn(sessionRepository, 'isActive');

      await expect(
        sessionService.verify(sign({ sub: USER_ID, workspace_id: WORKSPACE_ID, kind: 'user' }, 'x'.repeat(40)))
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(isActiveSpy).not.toHaveBeenCalled();
    });
  });
});
