import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { validateEnv } from './helpers/env.helper';

/**
 * Validated environment for every entry point (HTTP, CLI). The `.env` is looked up in the working directory
 * and in the repository root, because `pnpm --filter @manuals/api` runs with apps/api as the working directory
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv
    })
  ]
})
export class EnvConfigModule {}
