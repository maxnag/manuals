import { Fragment, type ReactNode } from 'react';

import { textDirection } from '../client/text-direction';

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
   * File names of the context; only brackets that start with one of them are citations
   *
   * @var {string[]}
   */
  readonly files: readonly string[];

  /**
   * ISO 639-1 language of the answer; sets its direction (Hebrew and Arabic are right to left), null when unknown
   *
   * @var {string | null}
   */
  readonly language: string | null;
}

/**
 * Answer with its citations highlighted and markdown bold rendered; other brackets stay plain text. A citation is
 * isolated as left-to-right, so "p. 41–42" keeps its order inside a right-to-left answer
 *
 * @param {IAnswerTextProps} props
 *
 * @returns {ReactNode}
 */
export const AnswerText = ({ text, files, language }: IAnswerTextProps): ReactNode => (
  <p dir={textDirection(language)} lang={language ?? undefined} className="leading-relaxed whitespace-pre-wrap">
    {text.split(MARKUP).map((part, index) => {
      if (files.some(file => part.startsWith(`[${file}`))) {
        return (
          <cite
            key={index}
            dir="ltr"
            className="mx-0.5 rounded bg-sky-100 px-1 text-xs whitespace-nowrap text-sky-800 not-italic dark:bg-sky-900/50 dark:text-sky-200">
            {part.slice(1, -1)}
          </cite>
        );
      }

      const bold = BOLD.exec(part);

      return bold ? <strong key={index}>{bold[1]}</strong> : <Fragment key={index}>{part}</Fragment>;
    })}
  </p>
);
