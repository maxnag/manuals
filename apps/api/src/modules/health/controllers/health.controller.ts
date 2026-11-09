import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';

import { HealthStatusEnum, IHealthResponse } from '@manuals/shared';

import { HealthService } from '../services/health.service';

/**
 * Health controller
 */
@ApiTags('health')
@Controller('health')
export class HealthController {
  /**
   * @param {HealthService} healthService
   */
  constructor(private readonly healthService: HealthService) {}

  /**
   * Infrastructure health: Postgres with pgvector, Redis, Ollama
   *
   * @throws {ServiceUnavailableException} If any check is "down"; the body has the same shape with error details
   *
   * @returns {Promise<IHealthResponse>}
   */
  @Get()
  @ApiOperation({
    summary: 'Infrastructure health',
    description:
      'Checks Postgres (pgvector version, applied migrations), Redis (maxmemory-policy) and Ollama ' +
      '(reachable, every configured model pulled). Ollama is skipped when the configuration does not use it.'
  })
  @ApiOkResponse({ description: 'All checks are "up" or "skipped".' })
  @ApiServiceUnavailableResponse({ description: 'At least one check is "down"; the body has the same shape with error details.' })
  async get(): Promise<IHealthResponse> {
    const result = await this.healthService.check();

    if (result.status !== HealthStatusEnum.OK) {
      throw new ServiceUnavailableException(result);
    }

    return result;
  }
}
