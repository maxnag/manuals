import { Fragment, type ReactNode } from 'react';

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
}

/**
 * Answer with its citations highlighted and markdown bold rendered; other brackets stay plain text
 *
 * @param {IAnswerTextProps} props
 *
 * @returns {ReactNode}
 */
export const AnswerText = ({ text, files }: IAnswerTextProps): ReactNode => (
  <p className="leading-relaxed whitespace-pre-wrap">
    {text.split(MARKUP).map((part, index) => {
      if (files.some(file => part.startsWith(`[${file}`))) {
        return (
          <cite
            key={index}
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
