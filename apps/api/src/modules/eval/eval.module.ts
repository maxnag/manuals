import { Module } from '@nestjs/common';

import { ChatModule } from '../chat/chat.module';
import { LanguageModule } from '../language/language.module';
import { ProvidersModule } from '../providers/providers.module';
import { SearchModule } from '../search/search.module';
import { EvalService } from './services/eval.service';

/**
 * Eval module: measures retrieval and generation on a set of questions with known answers
 */
@Module({
  imports: [ProvidersModule, LanguageModule, SearchModule, ChatModule],
  providers: [EvalService],
  exports: [EvalService]
})
export class EvalModule {}
