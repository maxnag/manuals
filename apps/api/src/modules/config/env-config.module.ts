import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { validateEnv } from './helpers/env.helper';

/**
 * Validated environment for every entry point (HTTP, CLI). The `.env` is looked up in the working directory
 * and in the repository root, because `pnpm --filter @manuals/api` runs with apps/api as the working directory.
 * `skipProcessEnv`: ConfigService reads only the validated environment. Without it, a variable the schema turned into
 * "not set" (`KEY=` in `.env` → undefined) falls through to the raw process.env and comes back as an empty string
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      skipProcessEnv: true,
      envFilePath: ['.env', '../../.env'],
      validate: validateEnv
    })
  ]
})
export class EnvConfigModule {}
