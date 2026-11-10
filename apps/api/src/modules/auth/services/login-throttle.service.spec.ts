import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ChainableCommander } from 'ioredis';

import { AUTH_LOGIN_LOCK_SECONDS, AUTH_LOGIN_MAX_FAILURES } from '../../../constants';
import { sha256 } from '../../../helpers/hash.helper';
import { RedisService } from '../../redis/services/redis.service';
import { LoginThrottleService } from './login-throttle.service';

const EMAIL = 'jane@example.com';
const KEY = `auth:login-failures:${sha256(EMAIL)}`;

describe('LoginThrottleService (unit)', () => {
  let moduleFixture: TestingModule;
  let loginThrottleService: LoginThrottleService;
  let redisService: RedisService;

  beforeEach(async () => {
    redisService = createMock<RedisService>();

    moduleFixture = await Test.createTestingModule({
      providers: [LoginThrottleService, { provide: RedisService, useValue: redisService }]
    }).compile();

    loginThrottleService = moduleFixture.get<LoginThrottleService>(LoginThrottleService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(loginThrottleService).toBeDefined();
  });

  describe('isLocked()', () => {
    it.each([
      ['no failures', null, false],
      ['one failure short of the limit', String(AUTH_LOGIN_MAX_FAILURES - 1), false],
      ['the limit', String(AUTH_LOGIN_MAX_FAILURES), true],
      ['over the limit', String(AUTH_LOGIN_MAX_FAILURES + 5), true]
    ])('%s → %s', async (_name, failures, locked) => {
      const getSpy = jest.spyOn(redisService.client, 'get').mockResolvedValue(failures);

      await expect(loginThrottleService.isLocked(EMAIL)).resolves.toBe(locked);
      expect(getSpy).toHaveBeenCalledWith(KEY);
    });

    it('keys the counter by the sha256 of the email, so Redis holds no addresses', async () => {
      const getSpy = jest.spyOn(redisService.client, 'get').mockResolvedValue(null);

      await loginThrottleService.isLocked(EMAIL);

      expect(getSpy.mock.calls[0]?.[0]).not.toContain(EMAIL);
    });

    it('fails open when Redis is down: not locked, and a warning', async () => {
      jest.spyOn(redisService.client, 'get').mockRejectedValue(new Error('Connection is closed.'));
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      await expect(loginThrottleService.isLocked(EMAIL)).resolves.toBe(false);
      expect(warnSpy).toHaveBeenCalledWith('Sign-in throttling is off, Redis is unavailable: Connection is closed.');
    });
  });

  describe('recordFailure()', () => {
    it('increments the counter and restarts its lock window in one transaction', async () => {
      const transaction = createMock<ChainableCommander>();
      const incrSpy = jest.spyOn(transaction, 'incr').mockReturnValue(transaction);
      const expireSpy = jest.spyOn(transaction, 'expire').mockReturnValue(transaction);
      const execSpy = jest.spyOn(transaction, 'exec').mockResolvedValue([]);

      jest.spyOn(redisService.client, 'multi').mockReturnValue(transaction);

      await loginThrottleService.recordFailure(EMAIL);

      expect(incrSpy).toHaveBeenCalledWith(KEY);
      expect(expireSpy).toHaveBeenCalledWith(KEY, AUTH_LOGIN_LOCK_SECONDS);
      expect(execSpy).toHaveBeenCalled();
    });

    it('does not throw when Redis is down', async () => {
      jest.spyOn(redisService.client, 'multi').mockImplementation(() => {
        throw new Error('Connection is closed.');
      });
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      await expect(loginThrottleService.recordFailure(EMAIL)).resolves.toBeUndefined();
    });
  });

  describe('reset()', () => {
    it('deletes the counter', async () => {
      const delSpy = jest.spyOn(redisService.client, 'del').mockResolvedValue(1);

      await loginThrottleService.reset(EMAIL);

      expect(delSpy).toHaveBeenCalledWith(KEY);
    });

    it('does not throw when Redis is down', async () => {
      jest.spyOn(redisService.client, 'del').mockRejectedValue(new Error('Connection is closed.'));
      jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

      await expect(loginThrottleService.reset(EMAIL)).resolves.toBeUndefined();
    });
  });
});
