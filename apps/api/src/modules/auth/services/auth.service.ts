import { ConflictException, HttpException, HttpStatus, Injectable, Logger, UnauthorizedException } from '@nestjs/common';

import { APIErrorCodeEnum, IAuthResponse, ILoginRequest, IRegisterRequest, IUser } from '@manuals/shared';

import { SessionService } from '../../session/services/session.service';
import { IUserRecord } from '../interfaces/user.interface';
import { UserRepository } from '../repositories/user.repository';
import { LoginThrottleService } from './login-throttle.service';
import { PasswordService } from './password.service';

/**
 * Lower-cased, trimmed email: the sign-in name, so that "Jane@Example.com " is the same account as "jane@example.com"
 *
 * @param {string} email
 *
 * @returns {string}
 */
const normalizeEmail = (email: string): string => email.trim().toLowerCase();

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
 * Accounts: registration, sign-in, token renewal. Each user owns one workspace, and every token is scoped to it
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
   * @param {UserRepository} userRepository
   */
  constructor(
    private readonly sessionService: SessionService,
    private readonly passwordService: PasswordService,
    private readonly loginThrottleService: LoginThrottleService,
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
    const { token, expiresAt } = await this.sessionService.issue(user.id, user.workspaceId);

    return { token, expires_at: expiresAt, user: toUser(user) };
  }
}
