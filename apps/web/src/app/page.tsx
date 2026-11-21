'use client';

import Link from 'next/link';
import { type ReactNode, useEffect, useRef } from 'react';

import { takeChatScroll } from '../client/chat-history';
import { ChatExchange } from '../components/chat-exchange';
import { ChatForm } from '../components/chat-form';
import { KeyRequiredBanner } from '../components/key-required-banner';
import { useChat } from '../hooks/use-chat';
import { useProviderSettings } from '../hooks/use-provider-settings';

/**
 * Chat: a question about the account's manuals, optionally restricted to categories. Questions go one at a time;
 * the newest answer is on top. The history and the calls live in useChat, the question form in ChatForm. Back from a
 * cited manual, the page returns to where it was left, once the stored history is on screen
 *
 * @returns {ReactNode}
 */
const ChatPage = (): ReactNode => {
  const { categories, categoriesError, isLoading, exchanges, asking, ask, clear } = useChat();
  const { keyRequired } = useProviderSettings();
  const scrollRestored = useRef(false);
  const historyShown = !isLoading && exchanges.length > 0;

  useEffect(() => {
    if (!historyShown || scrollRestored.current) {
      return;
    }

    scrollRestored.current = true;

    const scrollY = takeChatScroll();

    if (scrollY !== null) {
      window.scrollTo(0, scrollY);
    }
  }, [historyShown]);

  if (isLoading) {
    return <p className="text-sm text-zinc-500">Loading…</p>;
  }

  if (categoriesError) {
    return <p className="text-sm text-red-600 dark:text-red-400">{categoriesError.message}</p>;
  }

  if (!categories?.length) {
    return (
      <div className="space-y-2 py-12 text-center">
        {keyRequired && <KeyRequiredBanner action="upload manuals and ask questions" />}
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

      {keyRequired && <KeyRequiredBanner action="ask questions" />}

      <ChatForm
        categories={categories}
        asking={asking}
        blocked={keyRequired}
        canClear={exchanges.length > 0}
        onAsk={chatRequest => void ask(chatRequest)}
        onClear={clear}
      />

      <div className="space-y-4">
        {exchanges.map(exchange => (
          <ChatExchange
            key={exchange.id}
            question={exchange.question}
            categories={exchange.categories}
            response={exchange.response}
            error={exchange.error}
          />
        ))}
      </div>
    </div>
  );
};

export default ChatPage;
