import type { ReactNode } from 'react';

import type { IChatResponse } from '@manuals/shared';

import { sourcePlace } from '../client/source-place';
import { AnswerText } from './answer-text';
import { GuardrailBadge } from './guardrail-badge';
import { LanguageBadge } from './language-badge';
import { ScoreBar } from './score-bar';
import { SourceList } from './source-list';

/**
 * Props of one question and its answer
 */
interface IChatExchangeProps {
  /**
   * Question as the user asked it
   *
   * @var {string}
   */
  readonly question: string;

  /**
   * Category the question was restricted to; undefined for all manuals
   *
   * @var {string | undefined}
   */
  readonly category: string | undefined;

  /**
   * Answer; undefined while it is being generated or when the request failed
   *
   * @var {IChatResponse | undefined}
   */
  readonly response: IChatResponse | undefined;

  /**
   * Why the request failed
   *
   * @var {string | undefined}
   */
  readonly error: string | undefined;
}

/**
 * Everything the model was given: the question translations used for retrieval and the fragments with their text
 *
 * @param {{ response: IChatResponse }} props
 *
 * @returns {ReactNode}
 */
const AnswerContext = ({ response }: Readonly<{ response: IChatResponse }>): ReactNode => (
  <details className="text-sm">
    <summary className="cursor-pointer text-zinc-500 select-none hover:text-zinc-800 dark:hover:text-zinc-200">
      Show context ({response.used_chunks.length} fragments)
    </summary>
    <div className="mt-2 space-y-3">
      {response.translated_queries && response.translated_queries.length > 0 && (
        <div>
          <p className="text-xs text-zinc-500">Question translated for search:</p>
          <ul className="list-inside list-disc">
            {response.translated_queries.map(query => (
              <li key={query}>{query}</li>
            ))}
          </ul>
        </div>
      )}
      {response.used_chunks.map(chunk => (
        <div key={chunk.chunk_id} className="rounded border border-zinc-200 p-2 dark:border-zinc-800">
          <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            <span className="font-medium">{chunk.source_file}</span>
            <span className="text-zinc-500">{sourcePlace(chunk)}</span>
            {chunk.language && <LanguageBadge code={chunk.language} />}
            <ScoreBar score={chunk.score} />
          </div>
          <p className="max-h-48 overflow-y-auto text-xs whitespace-pre-wrap text-zinc-600 dark:text-zinc-400">{chunk.content}</p>
        </div>
      ))}
    </div>
  </details>
);

/**
 * One question with its answer: badges, the answer with highlighted citations, sources and the full context
 *
 * @param {IChatExchangeProps} props
 *
 * @returns {ReactNode}
 */
export const ChatExchange = ({ question, category, response, error }: IChatExchangeProps): ReactNode => (
  <article className="space-y-3 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p dir="auto" className="min-w-0 flex-1 font-medium whitespace-pre-wrap">
        {question}
      </p>
      {category && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-500 dark:bg-zinc-800">{category}</span>}
    </div>

    {!response && !error && <p className="animate-pulse text-sm text-zinc-500">Searching the manuals and writing the answer…</p>}
    {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

    {response && (
      <>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {response.answer_language && <LanguageBadge code={response.answer_language} />}
          {response.guardrail && <GuardrailBadge code={response.guardrail} />}
          {response.category && <span className="rounded bg-zinc-100 px-1.5 py-0.5 dark:bg-zinc-800">{response.category}</span>}
          <span className="text-zinc-500" title="Chat provider that wrote the answer">
            {response.provider ? `by ${response.provider}` : 'model not called'}
          </span>
        </div>

        <AnswerText
          text={response.answer}
          files={response.used_chunks.map(chunk => chunk.source_file)}
          language={response.answer_language}
        />

        {response.sources.length > 0 && (
          <div className="space-y-1">
            <p className="text-xs text-zinc-500">Sources</p>
            <SourceList sources={response.sources} />
          </div>
        )}

        {response.used_chunks.length > 0 && <AnswerContext response={response} />}
      </>
    )}
  </article>
);
