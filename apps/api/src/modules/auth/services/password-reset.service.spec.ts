import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { AUTH_PASSWORD_RESET_TTL_MINUTES } from '@manuals/shared';

import { AUTH_PASSWORD_RESET_COOLDOWN_KEY_PREFIX, AUTH_PASSWORD_RESET_COOLDOWN_SECONDS } from '../../../constants';
import { sha256 } from '../../../helpers/hash.helper';
import { IMailMessage } from '../../mail/interfaces/mail-message.interface';
import { MailService } from '../../mail/services/mail.service';
import { RedisService } from '../../redis/services/redis.service';
import { IUserRecord } from '../interfaces/user.interface';
import { PasswordResetRepository } from '../repositories/password-reset.repository';
import { UserRepository } from '../repositories/user.repository';
import { PasswordResetService } from './password-reset.service';

const WEB_URL = 'https://manuals.example.com';
const EMAIL = 'jane@example.com';
const USER: IUserRecord = {
  id: 'user-1',
  email: EMAIL,
  firstName: 'Jane',
  lastName: 'Doe',
  passwordHash: '$argon2id$stored',
  workspaceId: 'workspace-1',
  sessionVersion: 0
};
const LINK = /^https:\/\/manuals\.example\.com\/reset-password#token=([\w-]+)$/m;

/**
 * Lets the background send run to its end: every dependency is a mock that settles at once, so one macrotask is enough
 *
 * @returns {Promise<void>}
 */
const settle = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

/**
 * Token of the link in an email
 *
 * @param {IMailMessage | undefined} mail
 *
 * @returns {string}
 */
const tokenOf = (mail: IMailMessage | undefined): string => LINK.exec(mail?.text ?? '')?.[1] ?? '';

describe('PasswordResetService (unit)', () => {
  let moduleFixture: TestingModule;
  let passwordResetService: PasswordResetService;
  let mailService: MailService;
  let redisService: RedisService;
  let passwordResetRepository: PasswordResetRepository;
  let userRepository: UserRepository;
  let logSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let errorSpy: jest.SpyInstance;

  beforeEach(async () => {
    mailService = createMock<MailService>();
    redisService = createMock<RedisService>();
    passwordResetRepository = createMock<PasswordResetRepository>();
    userRepository = createMock<UserRepository>();

    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'WEB_URL' ? WEB_URL : undefined));

    moduleFixture = await Test.createTestingModule({
      providers: [
        PasswordResetService,
        { provide: MailService, useValue: mailService },
        { provide: RedisService, useValue: redisService },
        { provide: PasswordResetRepository, useValue: passwordResetRepository },
        { provide: UserRepository, useValue: userRepository },
        { provide: ConfigService, useValue: configService }
      ]
    }).compile();

    passwordResetService = moduleFixture.get<PasswordResetService>(PasswordResetService);

    jest.spyOn(redisService.client, 'set').mockResolvedValue('OK');
    jest.spyOn(userRepository, 'findByEmail').mockResolvedValue(USER);
    logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(passwordResetService).toBeDefined();
  });

  describe('requestLink()', () => {
    it('returns before anything is looked up or sent: the answer does not wait for SMTP', () => {
      const findSpy = jest.spyOn(userRepository, 'findByEmail');
      const sendSpy = jest.spyOn(mailService, 'send');

      expect(passwordResetService.requestLink(EMAIL)).toBeUndefined();
      expect(findSpy).not.toHaveBeenCalled();
      expect(sendSpy).not.toHaveBeenCalled();
    });

    it('emails the account a link to the web app whose token is stored only as its sha256', async () => {
      const replaceSpy = jest.spyOn(passwordResetRepository, 'replace');
      const sendSpy = jest.spyOn(mailService, 'send');

      passwordResetService.requestLink(EMAIL);
      await settle();

      const mail = sendSpy.mock.calls[0]?.[0];
      const token = tokenOf(mail);

      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(mail).toEqual(expect.objectContaining({ to: EMAIL, subject: 'Reset your Manuals password' }));
      expect(mail?.html).toContain(`href="${WEB_URL}/reset-password#token=${token}"`);
      expect(token).toMatch(/^[\w-]{43}$/);
      expect(replaceSpy).toHaveBeenCalledWith(USER.id, sha256(token), AUTH_PASSWORD_RESET_TTL_MINUTES);
      expect(replaceSpy.mock.calls[0]?.[1]).not.toBe(token);
      expect(logSpy).toHaveBeenCalledWith({ message: 'Password reset email sent', user_id: USER.id });
    });

    it('stores the link before the email goes out: a link in an email always exists', async () => {
      const order: string[] = [];

      jest.spyOn(passwordResetRepository, 'replace').mockImplementation(() => {
        order.push('replace');

        return Promise.resolve();
      });
      jest.spyOn(mailService, 'send').mockImplementation(() => {
        order.push('send');

        return Promise.resolve();
      });

      passwordResetService.requestLink(EMAIL);
      await settle();

      expect(order).toEqual(['replace', 'send']);
    });

    it('looks the account up by the lower-cased, trimmed email', async () => {
      const findSpy = jest.spyOn(userRepository, 'findByEmail');

      passwordResetService.requestLink('  Jane@Example.COM ');
      await settle();

      expect(findSpy).toHaveBeenCalledWith(EMAIL);
    });

    it('gives every request a new token', async () => {
      const sendSpy = jest.spyOn(mailService, 'send');

      passwordResetService.requestLink(EMAIL);
      passwordResetService.requestLink(EMAIL);
      await settle();

      expect(tokenOf(sendSpy.mock.calls[0]?.[0])).not.toBe(tokenOf(sendSpy.mock.calls[1]?.[0]));
    });

    it('starts a cooldown keyed by the sha256 of the email, only if none is running', async () => {
      const setSpy = jest.spyOn(redisService.client, 'set');

      passwordResetService.requestLink(EMAIL);
      await settle();

      expect(setSpy).toHaveBeenCalledWith(
        `${AUTH_PASSWORD_RESET_COOLDOWN_KEY_PREFIX}${sha256(EMAIL)}`,
        '1',
        'EX',
        AUTH_PASSWORD_RESET_COOLDOWN_SECONDS,
        'NX'
      );
      expect(JSON.stringify(setSpy.mock.calls)).not.toContain(EMAIL);
    });

    it('sends nothing while the cooldown of the email runs, and does not even look the account up', async () => {
      jest.spyOn(redisService.client, 'set').mockResolvedValue(null);
      const findSpy = jest.spyOn(userRepository, 'findByEmail');
      const sendSpy = jest.spyOn(mailService, 'send');

      passwordResetService.requestLink(EMAIL);
      await settle();

      expect(findSpy).not.toHaveBeenCalled();
      expect(sendSpy).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith('Password reset email skipped: one was sent to this address a moment ago');
    });

    it('fails open when Redis is down: the email goes out, with a warning', async () => {
      jest.spyOn(redisService.client, 'set').mockRejectedValue(new Error('Connection is closed.'));
      const sendSpy = jest.spyOn(mailService, 'send');

      passwordResetService.requestLink(EMAIL);
      await settle();

      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith('Password reset cooldown is off, Redis is unavailable: Connection is closed.');
    });

    it('stores and sends nothing for an email without an account', async () => {
      jest.spyOn(userRepository, 'findByEmail').mockResolvedValue(null);
      const replaceSpy = jest.spyOn(passwordResetRepository, 'replace');
      const sendSpy = jest.spyOn(mailService, 'send');

      passwordResetService.requestLink('nobody@example.com');
      await settle();

      expect(replaceSpy).not.toHaveBeenCalled();
      expect(sendSpy).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith('Password reset requested for an email without an account');
    });

    it.each([
      ['the SMTP server fails', 'mail', 'Greeting never received'],
      ['the database fails', 'database', 'Connection terminated']
    ])('logs one error with the cause when %s, and never rejects: nobody awaits it', async (_name, failing, reason) => {
      const failure = new Error(reason);

      if (failing === 'mail') {
        jest.spyOn(mailService, 'send').mockRejectedValue(failure);
      } else {
        jest.spyOn(passwordResetRepository, 'replace').mockRejectedValue(failure);
      }

      passwordResetService.requestLink(EMAIL);
      await settle();

      expect(errorSpy).toHaveBeenCalledTimes(1);
      expect(errorSpy).toHaveBeenCalledWith(`Password reset email was not sent: ${reason}`, failure.stack);
    });

    it('never writes the email or the token into a log line', async () => {
      const sendSpy = jest.spyOn(mailService, 'send').mockRejectedValue(new Error('Greeting never received'));

      passwordResetService.requestLink(EMAIL);
      await settle();

      const logged = JSON.stringify([logSpy.mock.calls, warnSpy.mock.calls, errorSpy.mock.calls]);

      expect(logged).not.toContain(EMAIL);
      expect(logged).not.toContain(tokenOf(sendSpy.mock.calls[0]?.[0]));
    });
  });

  describe('redeem()', () => {
    it('looks the link up by the sha256 of its token and gives the user back', async () => {
      const resetSpy = jest.spyOn(passwordResetRepository, 'resetPassword').mockResolvedValue('user-1');

      await expect(passwordResetService.redeem('the-token', '$argon2id$new')).resolves.toBe('user-1');
      expect(resetSpy).toHaveBeenCalledWith(sha256('the-token'), '$argon2id$new');
    });

    it('gives null for an unknown, expired or used link', async () => {
      jest.spyOn(passwordResetRepository, 'resetPassword').mockResolvedValue(null);

      await expect(passwordResetService.redeem('the-token', '$argon2id$new')).resolves.toBeNull();
    });
  });
});
