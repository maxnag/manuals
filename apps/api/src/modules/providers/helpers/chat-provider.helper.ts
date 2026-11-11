import { ChatAdapterEnum } from '@manuals/shared';

import { IChatEndpoint } from '../interfaces/chat-endpoint.interface';
import { IChatProvider } from '../interfaces/chat-provider.interface';
import { AnthropicChatProvider } from '../services/anthropic-chat.provider';
import { OpenAICompatibleChatProvider } from '../services/open-a-i-compatible-chat.provider';

/**
 * Builds the adapter that speaks the API family of an endpoint
 *
 * @param {IChatEndpoint} endpoint
 *
 * @returns {IChatProvider}
 */
export const createChatProvider = (endpoint: IChatEndpoint): IChatProvider => {
  switch (endpoint.adapter) {
    case ChatAdapterEnum.OPENAI_COMPATIBLE:
      return new OpenAICompatibleChatProvider(endpoint);
    case ChatAdapterEnum.ANTHROPIC:
      return new AnthropicChatProvider(endpoint);
  }
};
