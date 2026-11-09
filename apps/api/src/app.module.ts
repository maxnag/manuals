import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { validateEnv } from './modules/config/helpers/env.helper';
import { DatabaseModule } from './modules/database/database.module';
import { HealthModule } from './modules/health/health.module';
import { RedisModule } from './modules/redis/redis.module';

/**
 * Root module. The `.env` is looked up in the working directory and in the repository root,
 * because `pnpm --filter @manuals/api` runs the API with apps/api as the working directory
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv
    }),
    DatabaseModule,
    RedisModule,
    HealthModule
  ]
})
export class AppModule {}
