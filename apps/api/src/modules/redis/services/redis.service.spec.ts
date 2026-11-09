import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';

import { RedisService } from './redis.service';

const REDIS_URL = 'redis://localhost:6579';

describe('RedisService (unit)', () => {
  let moduleFixture: TestingModule;
  let redisService: RedisService;
  let warnSpy: jest.SpiedFunction<Logger['warn']>;

  beforeEach(async () => {
    const configService = createMock<ConfigService>();

    jest.spyOn(configService, 'get').mockImplementation((key: string) => (key === 'REDIS_URL' ? REDIS_URL : undefined));
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    moduleFixture = await Test.createTestingModule({
      providers: [RedisService, { provide: ConfigService, useValue: configService }]
    }).compile();

    redisService = moduleFixture.get<RedisService>(RedisService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(redisService).toBeDefined();
  });

  it('creates a lazy client that fails fast instead of queueing commands', () => {
    expect(redisService.client.options).toMatchObject({
      host: 'localhost',
      port: 6579,
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1
    });
  });

  describe('onModuleInit()', () => {
    it('connects on startup', async () => {
      const connectSpy = jest.spyOn(redisService.client, 'connect').mockResolvedValue();

      await redisService.onModuleInit();

      expect(connectSpy).toHaveBeenCalledTimes(1);
    });

    it('lets the API start when Redis is unavailable', async () => {
      jest.spyOn(redisService.client, 'connect').mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:6579'));

      await expect(redisService.onModuleInit()).resolves.toBeUndefined();
    });
  });

  describe('connection errors', () => {
    it('logs only the first error of an outage', () => {
      redisService.client.emit('error', new Error('connect ECONNREFUSED 127.0.0.1:6579'));
      redisService.client.emit('error', new Error('connect ECONNREFUSED 127.0.0.1:6579'));

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith('Redis connection error: connect ECONNREFUSED 127.0.0.1:6579');
    });

    it('logs again after the connection has recovered', () => {
      redisService.client.emit('error', new Error('first outage'));
      redisService.client.emit('ready');
      redisService.client.emit('error', new Error('second outage'));

      expect(warnSpy).toHaveBeenCalledTimes(2);
      expect(warnSpy).toHaveBeenLastCalledWith('Redis connection error: second outage');
    });
  });

  it('drops the connection on application shutdown', () => {
    const disconnectSpy = jest.spyOn(redisService.client, 'disconnect');

    redisService.onApplicationShutdown();

    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });
});
