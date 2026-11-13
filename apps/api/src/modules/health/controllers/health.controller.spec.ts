import { createMock } from '@golevelup/ts-jest';
import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { HealthCheckStatusEnum, HealthStatusEnum, IHealthResponse } from '@manuals/shared';

import { HealthService } from '../services/health.service';
import { HealthController } from './health.controller';

const up = { status: HealthCheckStatusEnum.UP, latency_ms: 1 };
const version = '1.2.3';

describe('HealthController (unit)', () => {
  let moduleFixture: TestingModule;
  let healthController: HealthController;
  let healthService: HealthService;

  beforeEach(async () => {
    healthService = createMock<HealthService>();
    moduleFixture = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [{ provide: HealthService, useValue: healthService }]
    }).compile();
    healthController = moduleFixture.get<HealthController>(HealthController);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(healthController).toBeDefined();
  });

  it('returns the health report when nothing is down (200)', async () => {
    const report: IHealthResponse = { status: HealthStatusEnum.OK, version, checks: { postgres: up, redis: up, ollama: up } };

    jest.spyOn(healthService, 'check').mockResolvedValue(report);

    await expect(healthController.get()).resolves.toBe(report);
  });

  it('answers 503 with the same report as the body when a check is down', async () => {
    const report: IHealthResponse = {
      status: HealthStatusEnum.ERROR,
      version,
      checks: { postgres: up, redis: { status: HealthCheckStatusEnum.DOWN, error: 'ECONNREFUSED' }, ollama: up }
    };

    jest.spyOn(healthService, 'check').mockResolvedValue(report);

    const error = await healthController.get().catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toEqual(report);
  });
});
