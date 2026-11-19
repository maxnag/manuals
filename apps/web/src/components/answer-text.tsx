import { Fragment, type ReactNode } from 'react';

import type { ISource } from '@manuals/shared';

import { citationTarget } from '../client/citation-target';
import { textDirection } from '../client/text-direction';
import { DocumentPlaceLink } from './document-place-link';

/**
 * Bracketed text or markdown bold on one line; split() with a capturing group keeps these parts in the result
 */
const MARKUP = /(\[[^[\]\n]+\]|\*\*[^*\n]+\*\*)/;

/**
 * Markdown bold, the only markdown the answers use besides line breaks and list dashes, which read fine as text
 */
const BOLD = /^\*\*([^*\n]+)\*\*$/;

/**
 * Props of the answer text
 */
interface IAnswerTextProps {
  /**
   * Answer with citations in the form [file, p. N] or [file, section]
   *
   * @var {string}
   */
  readonly text: string;

  /**
   * Fragments of the context; only brackets that start with the file name of one of them are citations, and a
   * citation links to the page of that manual
   *
   * @var {ISource[]}
   */
  readonly sources: readonly ISource[];

  /**
   * ISO 639-1 language of the answer; sets its direction (Hebrew and Arabic are right to left), null when unknown
   *
   * @var {string | null}
   */
  readonly language: string | null;
}

/**
 * Answer with its citations as links to the cited page and markdown bold rendered; other brackets stay plain text.
 * A citation is isolated as left-to-right, so "p. 41–42" keeps its order inside a right-to-left answer. A long file
 * name may break anywhere, so it never widens a phone screen; its place ("p. 14") stays on one line
 *
 * @param {IAnswerTextProps} props
 *
 * @returns {ReactNode}
 */
export const AnswerText = ({ text, sources, language }: IAnswerTextProps): ReactNode => (
  <p dir={textDirection(language)} lang={language ?? undefined} className="leading-relaxed wrap-anywhere whitespace-pre-wrap">
    {text.split(MARKUP).map((part, index) => {
      const target = part.startsWith('[') ? citationTarget(part.slice(1, -1), sources) : null;

      if (target) {
        const file = target.source.source_file;

        return (
          <cite key={index} dir="ltr" className="mx-0.5 not-italic">
            <DocumentPlaceLink
              documentId={target.source.document_id}
              place={target.place}
              className="rounded bg-sky-100 px-1 text-xs text-sky-800 underline-offset-2 hover:underline dark:bg-sky-900/50 dark:text-sky-200">
              {file}
              <span className="whitespace-nowrap">{part.slice(1 + file.length, -1)}</span>
            </DocumentPlaceLink>
          </cite>
        );
      }

      const bold = BOLD.exec(part);

      return bold ? <strong key={index}>{bold[1]}</strong> : <Fragment key={index}>{part}</Fragment>;
    })}
  </p>
);
