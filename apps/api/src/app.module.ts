import { Module } from '@nestjs/common';

import { ChatModule } from './modules/chat/chat.module';
import { EnvConfigModule } from './modules/config/env-config.module';
import { DatabaseModule } from './modules/database/database.module';
import { HealthModule } from './modules/health/health.module';
import { RedisModule } from './modules/redis/redis.module';

/**
 * Root module of the HTTP API
 */
@Module({
  imports: [EnvConfigModule, DatabaseModule, RedisModule, HealthModule, ChatModule]
})
export class AppModule {}
