import { Module } from '@nestjs/common';

import { LanguageDetectorService } from './services/language-detector.service';

/**
 * Language module
 */
@Module({
  providers: [LanguageDetectorService],
  exports: [LanguageDetectorService]
})
export class LanguageModule {}
