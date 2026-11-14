import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException
} from '@nestjs/common';

import { APIErrorCodeEnum, IAuthResponse, ILoginRequest, IRegisterRequest, IResetPasswordRequest, IUser } from '@manuals/shared';

import { SessionService } from '../../session/services/session.service';
import { normalizeEmail } from '../helpers/email.helper';
import { IUserRecord } from '../interfaces/user.interface';
import { UserRepository } from '../repositories/user.repository';
import { LoginThrottleService } from './login-throttle.service';
import { PasswordResetService } from './password-reset.service';
import { PasswordService } from './password.service';

/**
 * The public part of a user record
 *
 * @param {IUserRecord} user
 *
 * @returns {IUser}
 */
const toUser = (user: IUserRecord): IUser => ({
  id: user.id,
  email: user.email,
  first_name: user.firstName,
  last_name: user.lastName,
  workspace_id: user.workspaceId
});

/**
 * Accounts: registration, sign-in, token renewal, password reset. Each user owns one workspace, and every token is
 * scoped to it
 */
@Injectable()
export class AuthService {
  /**
   * Logger
   *
   * @var {Logger}
   */
  private readonly logger = new Logger(AuthService.name);

  /**
   * @param {SessionService} sessionService
   * @param {PasswordService} passwordService
   * @param {LoginThrottleService} loginThrottleService
   * @param {PasswordResetService} passwordResetService
   * @param {UserRepository} userRepository
   */
  constructor(
    private readonly sessionService: SessionService,
    private readonly passwordService: PasswordService,
    private readonly loginThrottleService: LoginThrottleService,
    private readonly passwordResetService: PasswordResetService,
    private readonly userRepository: UserRepository
  ) {}

  /**
   * Creates an account with an empty workspace and signs it in
   *
   * @param {IRegisterRequest} request
   *
   * @throws {ConflictException} If the email already has an account
   *
   * @returns {Promise<IAuthResponse>}
   */
  async register(request: IRegisterRequest): Promise<IAuthResponse> {
    const user = await this.userRepository.create({
      email: normalizeEmail(request.email),
      firstName: request.first_name.trim(),
      lastName: request.last_name.trim(),
      passwordHash: await this.passwordService.hash(request.password)
    });

    if (user === null) {
      this.logger.log('Registration refused: the email already has an account');

      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        code: APIErrorCodeEnum.EMAIL_TAKEN,
        message: 'An account with this email already exists'
      });
    }

    this.logger.log({ message: 'User registered', user_id: user.id, workspace_id: user.workspaceId });

    return this.signIn(user);
  }

  /**
   * Signs a user in by email and password. An unknown email and a wrong password get the same answer in the same time
   *
   * @param {ILoginRequest} request
   *
   * @throws {HttpException} 429 if the email is locked after too many failed attempts
   * @throws {UnauthorizedException} If the email is unknown or the password is wrong
   *
   * @returns {Promise<IAuthResponse>}
   */
  async login(request: ILoginRequest): Promise<IAuthResponse> {
    const email = normalizeEmail(request.email);

    if (await this.loginThrottleService.isLocked(email)) {
      this.logger.warn('Sign-in refused: too many failed attempts for one email');

      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: APIErrorCodeEnum.TOO_MANY_ATTEMPTS,
          message: 'Too many failed sign-in attempts: try again in a few minutes'
        },
        HttpStatus.TOO_MANY_REQUESTS
      );
    }

    const user = await this.userRepository.findByEmail(email);
    const passwordMatches = await this.passwordService.verify(user?.passwordHash, request.password);

    if (user === null || !passwordMatches) {
      await this.loginThrottleService.recordFailure(email);
      this.logger.log('Sign-in refused: invalid credentials');

      throw new UnauthorizedException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: APIErrorCodeEnum.INVALID_CREDENTIALS,
        message: 'Invalid email or password'
      });
    }

    await this.loginThrottleService.reset(email);
    this.logger.log({ message: 'User signed in', user_id: user.id });

    return this.signIn(user);
  }

  /**
   * Issues a fresh token for a user who still holds a valid one, so an active user never has to sign in again
   *
   * @param {string} userId
   *
   * @throws {UnauthorizedException} If the user no longer exists
   *
   * @returns {Promise<IAuthResponse>}
   */
  async refresh(userId: string): Promise<IAuthResponse> {
    return this.signIn(await this.findUser(userId));
  }

  /**
   * Sets a new password by a reset link and signs the user in; every session issued before stops working, and the
   * sign-in lockout of the email is lifted: whoever has the link owns the mailbox
   *
   * @param {IResetPasswordRequest} request
   *
   * @throws {BadRequestException} If the link is unknown, expired or already used
   *
   * @returns {Promise<IAuthResponse>}
   */
  async resetPassword(request: IResetPasswordRequest): Promise<IAuthResponse> {
    const userId = await this.passwordResetService.redeem(request.token, await this.passwordService.hash(request.password));

    if (userId === null) {
      this.logger.log('Password reset refused: the link is unknown, expired or already used');

      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: APIErrorCodeEnum.INVALID_RESET_TOKEN,
        message: 'This reset link is invalid or has expired: request a new one'
      });
    }

    const user = await this.findUser(userId);

    await this.loginThrottleService.reset(user.email);
    this.logger.log({ message: 'Password reset', user_id: user.id });

    return this.signIn(user);
  }

  /**
   * The signed-in user
   *
   * @param {string} userId
   *
   * @throws {UnauthorizedException} If the user no longer exists
   *
   * @returns {Promise<IUser>}
   */
  async me(userId: string): Promise<IUser> {
    return toUser(await this.findUser(userId));
  }

  /**
   * Finds the user of a valid token
   *
   * @param {string} userId
   *
   * @throws {UnauthorizedException} If the user no longer exists
   *
   * @returns {Promise<IUserRecord>}
   */
  private async findUser(userId: string): Promise<IUserRecord> {
    const user = await this.userRepository.findById(userId);

    if (user === null) {
      throw new UnauthorizedException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: APIErrorCodeEnum.INVALID_SESSION,
        message: 'The account of this session no longer exists'
      });
    }

    return user;
  }

  /**
   * Token and public profile of a user
   *
   * @param {IUserRecord} user
   *
   * @returns {Promise<IAuthResponse>}
   */
  private async signIn(user: IUserRecord): Promise<IAuthResponse> {
    const { token, expiresAt } = await this.sessionService.issue(user.id, user.workspaceId, user.sessionVersion);

    return { token, expires_at: expiresAt, user: toUser(user) };
  }
}
