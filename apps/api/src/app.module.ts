import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QueueOptions } from 'bullmq';

import { AuthModule } from './modules/auth/auth.module';
import { ChatModule } from './modules/chat/chat.module';
import { EnvConfigModule } from './modules/config/env-config.module';
import { EnvType } from './modules/config/helpers/env.helper';
import { DatabaseModule } from './modules/database/database.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { HealthModule } from './modules/health/health.module';
import { RedisModule } from './modules/redis/redis.module';
import { SettingsModule } from './modules/settings/settings.module';

/**
 * Root module of the HTTP API; it also runs the background ingestion of uploads (BullMQ on the same Redis)
 */
@Module({
  imports: [
    EnvConfigModule,
    DatabaseModule,
    RedisModule,
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvType, true>): QueueOptions => {
        const url: string = configService.get('REDIS_URL', { infer: true });

        return { connection: { url } };
      }
    }),
    HealthModule,
    AuthModule,
    ChatModule,
    DocumentsModule,
    SettingsModule
  ]
})
export class AppModule {}
