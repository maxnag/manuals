import { useState } from 'react';
import useSWR from 'swr';

import type { ICategory, IChatRequest } from '@manuals/shared';

import { askQuestion, listCategories } from '../client/chat-api';
import { CATEGORIES_CACHE_KEY } from '../constants';
import type { IChatState, IExchange } from '../interfaces/chat-state.interface';

/**
 * The chat: categories to ask about and the history of this page. The history is gone on reload
 *
 * @returns {IChatState}
 */
export const useChat = (): IChatState => {
  const { data: categories, error: categoriesError, isLoading } = useSWR<readonly ICategory[], Error>(CATEGORIES_CACHE_KEY, listCategories);
  const [exchanges, setExchanges] = useState<readonly IExchange[]>([]);
  const asking = exchanges.some(exchange => !exchange.response && !exchange.error);

  const settle = (id: string, result: Pick<IExchange, 'response' | 'error'>): void =>
    setExchanges(current => current.map(exchange => (exchange.id === id ? { ...exchange, ...result } : exchange)));

  const ask = async (chatRequest: IChatRequest): Promise<void> => {
    const id = crypto.randomUUID();

    setExchanges(current => [{ id, question: chatRequest.question, category: chatRequest.category }, ...current]);

    try {
      settle(id, { response: await askQuestion(chatRequest) });
    } catch (failure) {
      settle(id, { error: failure instanceof Error ? failure.message : 'The question could not be answered' });
    }
  };

  return { categories, categoriesError, isLoading, exchanges, asking, ask, clear: () => setExchanges([]) };
};
