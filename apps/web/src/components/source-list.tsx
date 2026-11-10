import type { ReactNode } from 'react';

import type { ISource } from '@manuals/shared';

import { LanguageBadge } from './language-badge';

/**
 * Where in the manual a fragment is: the page for PDFs, the section for formats without pages
 *
 * @param {ISource} source
 *
 * @returns {string}
 */
export const sourcePlace = (source: ISource): string => (source.page === null ? (source.section ?? '') : `p. ${source.page}`);

/**
 * Cosine similarity to the question as a bar and a number
 *
 * @param {{ score: number }} props
 *
 * @returns {ReactNode}
 */
export const ScoreBar = ({ score }: Readonly<{ score: number }>): ReactNode => (
  <span className="flex items-center gap-1.5" title="Cosine similarity to the question">
    <span className="h-1.5 w-16 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
      <span className="block h-full bg-emerald-500" style={{ width: `${Math.round(Math.max(0, Math.min(1, score)) * 100)}%` }} />
    </span>
    <span className="font-mono text-xs text-zinc-500">{score.toFixed(2)}</span>
  </span>
);

/**
 * Manual fragments an answer cites: file, place, language and similarity
 *
 * @param {{ sources: ISource[] }} props
 *
 * @returns {ReactNode}
 */
export const SourceList = ({ sources }: Readonly<{ sources: readonly ISource[] }>): ReactNode => (
  <ul className="space-y-1 text-sm">
    {sources.map(source => (
      <li key={`${source.source_file}|${source.page}|${source.section}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">{source.source_file}</span>
        <span className="text-zinc-500">{sourcePlace(source)}</span>
        {source.language && <LanguageBadge code={source.language} />}
        <ScoreBar score={source.score} />
      </li>
    ))}
  </ul>
);
