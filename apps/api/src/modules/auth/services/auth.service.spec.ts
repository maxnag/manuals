import { createMock } from '@golevelup/ts-jest';
import { BadRequestException, ConflictException, HttpStatus, Logger, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { APIErrorCodeEnum, IRegisterRequest } from '@manuals/shared';

import { SessionService } from '../../session/services/session.service';
import { IUserRecord } from '../interfaces/user.interface';
import { UserRepository } from '../repositories/user.repository';
import { AuthService } from './auth.service';
import { LoginThrottleService } from './login-throttle.service';
import { PasswordResetService } from './password-reset.service';
import { PasswordService } from './password.service';

const USER: IUserRecord = {
  id: 'user-1',
  email: 'jane@example.com',
  firstName: 'Jane',
  lastName: 'Doe',
  passwordHash: '$argon2id$stored',
  workspaceId: 'workspace-1',
  sessionVersion: 0
};
const TOKEN = { token: 'signed-token', expiresAt: '2030-01-01T00:00:00.000Z' };
const RESPONSE = {
  token: 'signed-token',
  expires_at: '2030-01-01T00:00:00.000Z',
  user: { id: 'user-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', workspace_id: 'workspace-1' }
};

describe('AuthService (unit)', () => {
  let moduleFixture: TestingModule;
  let authService: AuthService;
  let sessionService: SessionService;
  let passwordService: PasswordService;
  let loginThrottleService: LoginThrottleService;
  let userRepository: UserRepository;
  let passwordResetService: PasswordResetService;

  beforeEach(async () => {
    sessionService = createMock<SessionService>();
    passwordService = createMock<PasswordService>();
    loginThrottleService = createMock<LoginThrottleService>();
    userRepository = createMock<UserRepository>();
    passwordResetService = createMock<PasswordResetService>();

    moduleFixture = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: SessionService, useValue: sessionService },
        { provide: PasswordService, useValue: passwordService },
        { provide: LoginThrottleService, useValue: loginThrottleService },
        { provide: PasswordResetService, useValue: passwordResetService },
        { provide: UserRepository, useValue: userRepository }
      ]
    }).compile();

    authService = moduleFixture.get<AuthService>(AuthService);

    jest.spyOn(sessionService, 'issue').mockResolvedValue(TOKEN);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(authService).toBeDefined();
  });

  describe('register()', () => {
    const REQUEST: IRegisterRequest = {
      email: '  Jane@Example.COM ',
      password: 'correct horse',
      first_name: ' Jane ',
      last_name: "O'Brien-Doe"
    };

    it('stores a lower-cased email, trimmed names and the hash, never the password', async () => {
      jest.spyOn(passwordService, 'hash').mockResolvedValue('$argon2id$new');
      const createSpy = jest.spyOn(userRepository, 'create').mockResolvedValue(USER);

      await authService.register(REQUEST);

      expect(createSpy).toHaveBeenCalledWith({
        email: 'jane@example.com',
        firstName: 'Jane',
        lastName: "O'Brien-Doe",
        passwordHash: '$argon2id$new'
      });
    });

    it('signs the new user in: a token for their workspace and the public profile', async () => {
      jest.spyOn(userRepository, 'create').mockResolvedValue(USER);
      const issueSpy = jest.spyOn(sessionService, 'issue');

      await expect(authService.register(REQUEST)).resolves.toEqual(RESPONSE);
      expect(issueSpy).toHaveBeenCalledWith('user-1', 'workspace-1', 0);
    });

    it('refuses a taken email with 409 email_taken', async () => {
      jest.spyOn(userRepository, 'create').mockResolvedValue(null);
      const registration = authService.register(REQUEST);

      await expect(registration).rejects.toBeInstanceOf(ConflictException);
      await expect(registration).rejects.toMatchObject({ response: { code: APIErrorCodeEnum.EMAIL_TAKEN } });
    });
  });

  describe('login()', () => {
    it('signs in with a lower-cased email and forgets earlier failures', async () => {
      const findSpy = jest.spyOn(userRepository, 'findByEmail').mockResolvedValue(USER);
      const verifySpy = jest.spyOn(passwordService, 'verify').mockResolvedValue(true);
      const resetSpy = jest.spyOn(loginThrottleService, 'reset');

      jest.spyOn(loginThrottleService, 'isLocked').mockResolvedValue(false);

      await expect(authService.login({ email: ' JANE@example.com', password: 'correct horse' })).resolves.toEqual(RESPONSE);
      expect(findSpy).toHaveBeenCalledWith('jane@example.com');
      expect(verifySpy).toHaveBeenCalledWith('$argon2id$stored', 'correct horse');
      expect(resetSpy).toHaveBeenCalledWith('jane@example.com');
    });

    it.each([
      ['a wrong password', USER],
      ['an unknown email', null]
    ])('refuses %s with the same 401 invalid_credentials and counts the failure', async (_name, user) => {
      jest.spyOn(loginThrottleService, 'isLocked').mockResolvedValue(false);
      jest.spyOn(userRepository, 'findByEmail').mockResolvedValue(user);
      const verifySpy = jest.spyOn(passwordService, 'verify').mockResolvedValue(false);
      const recordSpy = jest.spyOn(loginThrottleService, 'recordFailure');
      const issueSpy = jest.spyOn(sessionService, 'issue');
      const login = authService.login({ email: 'jane@example.com', password: 'wrong' });

      await expect(login).rejects.toBeInstanceOf(UnauthorizedException);
      await expect(login).rejects.toMatchObject({
        response: { statusCode: 401, code: APIErrorCodeEnum.INVALID_CREDENTIALS, message: 'Invalid email or password' }
      });
      expect(verifySpy).toHaveBeenCalledWith(user?.passwordHash, 'wrong');
      expect(recordSpy).toHaveBeenCalledWith('jane@example.com');
      expect(issueSpy).not.toHaveBeenCalled();
    });

    it('refuses a locked email with 429 before looking at the password, even a right one', async () => {
      jest.spyOn(loginThrottleService, 'isLocked').mockResolvedValue(true);
      const findSpy = jest.spyOn(userRepository, 'findByEmail');
      const login = authService.login({ email: 'jane@example.com', password: 'correct horse' });

      await expect(login).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
        response: { code: APIErrorCodeEnum.TOO_MANY_ATTEMPTS }
      });
      expect(findSpy).not.toHaveBeenCalled();
    });
  });

  describe('refresh()', () => {
    it('issues a fresh token for an existing user', async () => {
      jest.spyOn(userRepository, 'findById').mockResolvedValue(USER);

      await expect(authService.refresh('user-1')).resolves.toEqual(RESPONSE);
    });

    it('refuses with 401 invalid_session when the account is gone', async () => {
      jest.spyOn(userRepository, 'findById').mockResolvedValue(null);

      await expect(authService.refresh('user-1')).rejects.toMatchObject({
        response: { code: APIErrorCodeEnum.INVALID_SESSION }
      });
    });
  });

  describe('resetPassword()', () => {
    const REQUEST = { token: 'reset-token', password: 'a new password' };
    const RESET_USER: IUserRecord = { ...USER, sessionVersion: 1 };

    it('stores the hash of the new password, never the password, and signs in with the raised session version', async () => {
      const hashSpy = jest.spyOn(passwordService, 'hash').mockResolvedValue('$argon2id$new');
      const redeemSpy = jest.spyOn(passwordResetService, 'redeem').mockResolvedValue('user-1');
      const findSpy = jest.spyOn(userRepository, 'findById').mockResolvedValue(RESET_USER);
      const issueSpy = jest.spyOn(sessionService, 'issue');

      await expect(authService.resetPassword(REQUEST)).resolves.toEqual(RESPONSE);
      expect(hashSpy).toHaveBeenCalledWith('a new password');
      expect(redeemSpy).toHaveBeenCalledWith('reset-token', '$argon2id$new');
      expect(findSpy).toHaveBeenCalledWith('user-1');
      expect(issueSpy).toHaveBeenCalledWith('user-1', 'workspace-1', 1);
    });

    it('lifts the sign-in lock of the email: whoever reads the mailbox owns the account', async () => {
      jest.spyOn(passwordResetService, 'redeem').mockResolvedValue('user-1');
      jest.spyOn(userRepository, 'findById').mockResolvedValue(RESET_USER);
      const resetSpy = jest.spyOn(loginThrottleService, 'reset');

      await authService.resetPassword(REQUEST);

      expect(resetSpy).toHaveBeenCalledWith('jane@example.com');
    });

    it('refuses an unknown, expired or used link with 400 invalid_reset_token and signs nobody in', async () => {
      jest.spyOn(passwordResetService, 'redeem').mockResolvedValue(null);
      const issueSpy = jest.spyOn(sessionService, 'issue');
      const resetSpy = jest.spyOn(loginThrottleService, 'reset');
      const reset = authService.resetPassword(REQUEST);

      await expect(reset).rejects.toBeInstanceOf(BadRequestException);
      await expect(reset).rejects.toMatchObject({
        response: {
          statusCode: 400,
          code: APIErrorCodeEnum.INVALID_RESET_TOKEN,
          message: 'This reset link is invalid or has expired: request a new one'
        }
      });
      expect(issueSpy).not.toHaveBeenCalled();
      expect(resetSpy).not.toHaveBeenCalled();
    });

    it('refuses with 401 when the account is gone right after the reset', async () => {
      jest.spyOn(passwordResetService, 'redeem').mockResolvedValue('user-1');
      jest.spyOn(userRepository, 'findById').mockResolvedValue(null);

      await expect(authService.resetPassword(REQUEST)).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('me()', () => {
    it('gives the public profile, without the password hash', async () => {
      jest.spyOn(userRepository, 'findById').mockResolvedValue(USER);

      const user = await authService.me('user-1');

      expect(user).toEqual(RESPONSE.user);
      expect(JSON.stringify(user)).not.toContain('argon2');
    });

    it('refuses with 401 when the account is gone', async () => {
      jest.spyOn(userRepository, 'findById').mockResolvedValue(null);

      await expect(authService.me('user-1')).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
