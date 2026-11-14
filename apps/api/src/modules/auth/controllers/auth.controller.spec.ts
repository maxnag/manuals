import { createMock } from '@golevelup/ts-jest';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { IAuthResponse } from '@manuals/shared';

import { WorkspaceGuard } from '../../session/guards/workspace.guard';
import { AuthService } from '../services/auth.service';
import { PasswordResetService } from '../services/password-reset.service';
import { AuthController } from './auth.controller';

const USER = { id: 'user-1', email: 'jane@example.com', first_name: 'Jane', last_name: 'Doe', workspace_id: 'workspace-1' };
const RESPONSE: IAuthResponse = { token: 't', expires_at: '2030-01-01T00:00:00.000Z', user: USER };

describe('AuthController (unit)', () => {
  let moduleFixture: TestingModule;
  let authController: AuthController;
  let authService: AuthService;
  let passwordResetService: PasswordResetService;

  beforeEach(async () => {
    authService = createMock<AuthService>();
    passwordResetService = createMock<PasswordResetService>();

    moduleFixture = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: PasswordResetService, useValue: passwordResetService }
      ]
    })
      .overrideGuard(WorkspaceGuard)
      .useValue(createMock<WorkspaceGuard>())
      .compile();

    authController = moduleFixture.get<AuthController>(AuthController);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(authController).toBeDefined();
  });

  it('register() passes the body on and returns the session', async () => {
    const body = { email: 'jane@example.com', password: 'correct horse', first_name: 'Jane', last_name: 'Doe' };
    const registerSpy = jest.spyOn(authService, 'register').mockResolvedValue(RESPONSE);

    await expect(authController.register(body)).resolves.toBe(RESPONSE);
    expect(registerSpy).toHaveBeenCalledWith(body);
  });

  it('register() lets the conflict through', async () => {
    jest.spyOn(authService, 'register').mockRejectedValue(new ConflictException());

    await expect(authController.register({ email: 'a@b.co', password: 'p', first_name: 'A', last_name: 'B' })).rejects.toBeInstanceOf(
      ConflictException
    );
  });

  it('login() passes the body on and returns the session', async () => {
    const loginSpy = jest.spyOn(authService, 'login').mockResolvedValue(RESPONSE);

    await expect(authController.login({ email: 'jane@example.com', password: 'correct horse' })).resolves.toBe(RESPONSE);
    expect(loginSpy).toHaveBeenCalledWith({ email: 'jane@example.com', password: 'correct horse' });
  });

  it('login() lets invalid credentials through', async () => {
    jest.spyOn(authService, 'login').mockRejectedValue(new UnauthorizedException());

    await expect(authController.login({ email: 'jane@example.com', password: 'wrong' })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refresh() renews the session of the user', async () => {
    const refreshSpy = jest.spyOn(authService, 'refresh').mockResolvedValue(RESPONSE);

    await expect(authController.refresh('user-1')).resolves.toBe(RESPONSE);
    expect(refreshSpy).toHaveBeenCalledWith('user-1');
  });

  it('me() returns the user, or lets a gone account through', async () => {
    jest.spyOn(authService, 'me').mockResolvedValueOnce(USER).mockRejectedValueOnce(new UnauthorizedException());

    await expect(authController.me('user-1')).resolves.toBe(USER);
    await expect(authController.me('user-1')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('forgotPassword() starts sending the link and answers at once, whatever the email', () => {
    const requestSpy = jest.spyOn(passwordResetService, 'requestLink');

    expect(authController.forgotPassword({ email: 'jane@example.com' })).toBeUndefined();
    expect(requestSpy).toHaveBeenCalledWith('jane@example.com');
  });

  it('resetPassword() passes the body on and returns the new session', async () => {
    const body = { token: 'reset-token', password: 'a new password' };
    const resetSpy = jest.spyOn(authService, 'resetPassword').mockResolvedValue(RESPONSE);

    await expect(authController.resetPassword(body)).resolves.toBe(RESPONSE);
    expect(resetSpy).toHaveBeenCalledWith(body);
  });

  it('resetPassword() lets an invalid link through', async () => {
    jest.spyOn(authService, 'resetPassword').mockRejectedValue(new BadRequestException());

    await expect(authController.resetPassword({ token: 'used', password: 'a new password' })).rejects.toBeInstanceOf(BadRequestException);
  });
});
