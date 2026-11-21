import type { ReactNode } from 'react';

import type { ISource } from '@manuals/shared';

import { categoryKey } from '../client/category-rank';
import { sourcePlace } from '../client/source-place';
import { DocumentPlaceLink } from './document-place-link';
import { LanguageBadge } from './language-badge';
import { ScoreBar } from './score-bar';

/**
 * Props of the source list
 */
interface ISourceListProps {
  /**
   * Fragments the answer cites
   *
   * @var {ISource[]}
   */
  readonly sources: readonly ISource[];

  /**
   * Categories the question was asked within: every source has them, and they are shown once, above the answer
   *
   * @var {string[]}
   */
  readonly askedWithin: readonly string[];
}

/**
 * Manual fragments an answer cites: file and place, linked to that page of the manual, the other categories of the
 * manual, language and similarity
 *
 * @param {ISourceListProps} props
 *
 * @returns {ReactNode}
 */
export const SourceList = ({ sources, askedWithin }: ISourceListProps): ReactNode => {
  const asked = new Set(askedWithin.map(categoryKey));

  return (
    <ul className="space-y-1 text-sm">
      {sources.map(source => (
        <li key={`${source.source_file}|${source.page}|${source.section}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <DocumentPlaceLink
            documentId={source.document_id}
            place={source}
            className="min-w-0 wrap-anywhere underline-offset-2 hover:underline">
            <span className="font-medium">{source.source_file}</span>{' '}
            <span className="whitespace-nowrap text-zinc-500">{sourcePlace(source)}</span>
          </DocumentPlaceLink>
          {source.categories
            .filter(name => !asked.has(categoryKey(name)))
            .map(name => (
              <span
                key={name}
                title="Category of the manual"
                className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-500 dark:bg-zinc-800">
                {name}
              </span>
            ))}
          {source.language && <LanguageBadge code={source.language} subject="Fragment language" />}
          <ScoreBar score={source.score} />
        </li>
      ))}
    </ul>
  );
};
