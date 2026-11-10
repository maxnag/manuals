'use client';

import Link from 'next/link';
import { type KeyboardEvent, type ReactNode, type SubmitEvent, useRef, useState } from 'react';
import useSWR from 'swr';

import { CHAT_QUESTION_MAX_LENGTH, type ICategory, type IChatRequest, type IChatResponse } from '@manuals/shared';

import { request } from '../client/request';
import { ChatExchange } from '../components/chat-exchange';

/**
 * A question of this page and what came back for it
 */
interface IExchange {
  readonly id: string;
  readonly question: string;
  readonly category: string | undefined;
  readonly response?: IChatResponse;
  readonly error?: string;
}

/**
 * Chat: a question about the account's manuals, optionally restricted to one category. Questions go one at a time;
 * the newest answer is on top. The history lives in the page: it is gone on reload, and "Clear chat" empties it
 *
 * @returns {ReactNode}
 */
const ChatPage = (): ReactNode => {
  const { data: categories, error: categoriesError, isLoading } = useSWR<readonly ICategory[], Error>('categories', request);
  const [question, setQuestion] = useState('');
  const [category, setCategory] = useState('');
  const [exchanges, setExchanges] = useState<readonly IExchange[]>([]);
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const asking = exchanges.some(exchange => !exchange.response && !exchange.error);

  const settle = (id: string, result: Pick<IExchange, 'response' | 'error'>): void =>
    setExchanges(current => current.map(exchange => (exchange.id === id ? { ...exchange, ...result } : exchange)));

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();

    const asked = question.trim();

    if (!asked || asking) {
      return;
    }

    const id = crypto.randomUUID();
    const chatRequest: IChatRequest = category ? { question: asked, category } : { question: asked };

    setExchanges(current => [{ id, question: asked, category: chatRequest.category }, ...current]);
    setQuestion('');

    try {
      settle(id, {
        response: await request<IChatResponse>('chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(chatRequest)
        })
      });
    } catch (failure) {
      settle(id, { error: failure instanceof Error ? failure.message : 'The question could not be answered' });
    }
  };

  const clearChat = (): void => {
    setExchanges([]);
    questionRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  if (isLoading) {
    return <p className="text-sm text-zinc-500">Loading…</p>;
  }

  if (categoriesError) {
    return <p className="text-sm text-red-600 dark:text-red-400">{categoriesError.message}</p>;
  }

  if (!categories?.length) {
    return (
      <div className="space-y-2 py-12 text-center">
        <h1 className="text-xl font-semibold">Ask your manuals</h1>
        <p className="text-sm text-zinc-500">There is nothing to ask about yet: no manual is ready.</p>
        <Link
          href="/documents"
          className="inline-block rounded bg-zinc-900 px-4 py-1.5 text-sm text-white dark:bg-zinc-100 dark:text-zinc-900">
          Upload a manual
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Ask your manuals</h1>
        <p className="text-sm text-zinc-500">
          Any language. Answers come only from your manuals, with citations — or an honest &quot;not found&quot;.
        </p>
      </div>

      <form onSubmit={event => void onSubmit(event)} className="space-y-2">
        <textarea
          ref={questionRef}
          aria-label="Question"
          required
          rows={3}
          maxLength={CHAT_QUESTION_MAX_LENGTH}
          value={question}
          disabled={asking}
          onChange={event => setQuestion(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="e.g. What does error E-5 mean?"
          className="w-full resize-y rounded border border-zinc-300 bg-white px-3 py-2 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={category}
            disabled={asking}
            onChange={event => setCategory(event.target.value)}
            className="rounded border border-zinc-300 bg-white px-2 py-1.5 text-sm disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900">
            <option value="">All manuals</option>
            {categories.map(({ category: name, documents }) => (
              <option key={name} value={name}>
                {name} ({documents})
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
            {asking ? 'Answering…' : 'Ask'}
          </button>
          <span className="text-xs text-zinc-500">Enter to ask, Shift+Enter for a new line</span>
          {exchanges.length > 0 && (
            <button
              type="button"
              disabled={asking}
              onClick={clearChat}
              className="ml-auto rounded border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800">
              Clear chat
            </button>
          )}
        </div>
      </form>

      <div className="space-y-4">
        {exchanges.map(exchange => (
          <ChatExchange
            key={exchange.id}
            question={exchange.question}
            category={exchange.category}
            response={exchange.response}
            error={exchange.error}
          />
        ))}
      </div>
    </div>
  );
};

export default ChatPage;
