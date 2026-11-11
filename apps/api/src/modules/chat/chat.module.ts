import { Module } from '@nestjs/common';

import { ProvidersModule } from '../providers/providers.module';
import { SearchModule } from '../search/search.module';
import { SessionModule } from '../session/session.module';
import { ChatController } from './controllers/chat.controller';
import { ChatService } from './services/chat.service';

/**
 * Chat module: answers questions from the manuals
 */
@Module({
  imports: [SessionModule, ProvidersModule, SearchModule],
  controllers: [ChatController],
  providers: [ChatService],
  exports: [ChatService]
})
export class ChatModule {}
