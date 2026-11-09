import { Global, Module } from '@nestjs/common';

import { RedisService } from './services/redis.service';

/**
 * Redis module
 */
@Global()
@Module({
  providers: [RedisService],
  exports: [RedisService]
})
export class RedisModule {}
