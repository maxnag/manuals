'use client';

import { type KeyboardEvent, type ReactNode, type SubmitEvent, useRef, useState } from 'react';

import { CHAT_QUESTION_MAX_LENGTH, type ICategory, type IChatRequest } from '@manuals/shared';

/**
 * Props of the question form
 */
interface IChatFormProps {
  /**
   * Categories the question can be restricted to
   *
   * @var {ICategory[]}
   */
  readonly categories: readonly ICategory[];

  /**
   * Whether a question is waiting for its answer; the form is locked meanwhile
   *
   * @var {boolean}
   */
  readonly asking: boolean;

  /**
   * Whether questions need an API key the workspace has not stored; the form is locked
   * @var {boolean}
   */
  readonly blocked?: boolean;

  /**
   * Whether there is a history to clear
   *
   * @var {boolean}
   */
  readonly canClear: boolean;

  /**
   * Called with the trimmed question and the chosen category
   *
   * @var {(chatRequest: IChatRequest) => void}
   */
  readonly onAsk: (chatRequest: IChatRequest) => void;

  /**
   * Called when the history is to be cleared
   *
   * @var {() => void}
   */
  readonly onClear: () => void;
}

/**
 * Question form: Enter asks, Shift+Enter starts a new line, and Enter that confirms an IME composition does neither.
 * The question is emptied once asked, the category stays for the next question
 *
 * @param {IChatFormProps} props
 *
 * @returns {ReactNode}
 */
export const ChatForm = ({ categories, asking, blocked = false, canClear, onAsk, onClear }: IChatFormProps): ReactNode => {
  const [question, setQuestion] = useState('');
  const locked = asking || blocked;
  const [category, setCategory] = useState('');
  const questionRef = useRef<HTMLTextAreaElement>(null);

  const onSubmit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();

    const asked = question.trim();

    if (!asked || locked) {
      return;
    }

    setQuestion('');
    onAsk(category ? { question: asked, categories: [category] } : { question: asked });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  };

  const clear = (): void => {
    onClear();
    questionRef.current?.focus();
  };

  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <textarea
        ref={questionRef}
        aria-label="Question"
        required
        rows={3}
        maxLength={CHAT_QUESTION_MAX_LENGTH}
        value={question}
        disabled={locked}
        onChange={event => setQuestion(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="e.g. What does error E-5 mean?"
        className="w-full resize-y rounded border border-zinc-300 bg-white px-3 py-2 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900"
      />
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={category}
          disabled={locked}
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
          disabled={locked || !question.trim()}
          className="rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          {asking ? 'Answering…' : 'Ask'}
        </button>
        <span className="text-xs text-zinc-500">Enter to ask, Shift+Enter for a new line</span>
        {canClear && (
          <button
            type="button"
            disabled={asking}
            onClick={clear}
            className="ml-auto rounded border border-zinc-300 px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800">
            Clear chat
          </button>
        )}
      </div>
    </form>
  );
};
