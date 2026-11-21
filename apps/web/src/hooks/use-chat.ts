import { useMemo, useState, useSyncExternalStore } from 'react';
import useSWR from 'swr';

import type { ICategory, IChatRequest } from '@manuals/shared';

import { askQuestion, listCategories } from '../client/chat-api';
import { readChatHistory, subscribeChatHistory, writeChatHistory } from '../client/chat-history';
import { CATEGORIES_CACHE_KEY } from '../constants';
import type { IChatState, IExchange } from '../interfaces/chat-state.interface';
import { useCurrentUserId } from './use-current-user-id';

/**
 * History the server renders: sessionStorage exists only in the browser, so the stored history appears right after
 * hydration, and the server and the first client render agree
 */
const SERVER_HISTORY: readonly IExchange[] = [];

/**
 * History snapshot of the server render
 *
 * @returns {readonly IExchange[]}
 */
const serverHistory = (): readonly IExchange[] => SERVER_HISTORY;

/**
 * The chat: categories to ask about and the history of this tab. Answered questions are kept in sessionStorage, so
 * opening a cited manual and coming back, or reloading, keeps them; the question being answered is kept only here
 *
 * @returns {IChatState}
 */
export const useChat = (): IChatState => {
  const userId = useCurrentUserId();
  const { data: categories, error: categoriesError, isLoading } = useSWR<readonly ICategory[], Error>(CATEGORIES_CACHE_KEY, listCategories);
  const history = useSyncExternalStore(subscribeChatHistory, () => readChatHistory(userId), serverHistory);
  const [pending, setPending] = useState<IExchange | null>(null);
  const exchanges = useMemo(() => (pending ? [pending, ...history] : history), [pending, history]);

  const ask = async (chatRequest: IChatRequest): Promise<void> => {
    const exchange: IExchange = { id: crypto.randomUUID(), question: chatRequest.question, categories: chatRequest.categories };
    let settled: IExchange;

    setPending(exchange);

    try {
      settled = { ...exchange, response: await askQuestion(chatRequest) };
    } catch (failure) {
      settled = { ...exchange, error: failure instanceof Error ? failure.message : 'The question could not be answered' };
    }

    writeChatHistory(userId, [settled, ...readChatHistory(userId)]);
    setPending(null);
  };

  return {
    categories,
    categoriesError,
    isLoading,
    exchanges,
    asking: pending !== null,
    ask,
    clear: () => writeChatHistory(userId, [])
  };
};
