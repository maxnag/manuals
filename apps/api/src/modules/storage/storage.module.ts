import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import path from 'node:path';

import { StorageDriverEnum } from '@manuals/shared';

import { CLI_REPOSITORY_ROOT, FILE_STORAGE } from '../../constants';
import { EnvType } from '../config/helpers/env.helper';
import { IFileStorage } from './interfaces/file-storage.interface';
import { LocalFileStorage } from './services/local-file.storage';

/**
 * Builds the storage of each driver; adding S3 or Google Cloud Storage is one more entry and its variables
 */
const STORAGE_FACTORIES: Readonly<Record<StorageDriverEnum, (configService: ConfigService<EnvType, true>) => IFileStorage>> = {
  [StorageDriverEnum.LOCAL]: configService =>
    new LocalFileStorage(path.resolve(CLI_REPOSITORY_ROOT, configService.get('STORAGE_LOCAL_DIRECTORY', { infer: true })))
};

/**
 * Storage module: the active IFileStorage behind the FILE_STORAGE token
 */
@Module({
  providers: [
    {
      provide: FILE_STORAGE,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvType, true>): IFileStorage =>
        STORAGE_FACTORIES[configService.get('STORAGE_DRIVER', { infer: true })](configService)
    }
  ],
  exports: [FILE_STORAGE]
})
export class StorageModule {}
