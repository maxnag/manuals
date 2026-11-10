import type { ReactNode } from 'react';

import type { ISource } from '@manuals/shared';

import { sourcePlace } from '../client/source-place';
import { LanguageBadge } from './language-badge';
import { ScoreBar } from './score-bar';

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
