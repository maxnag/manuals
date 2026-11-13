import {
  INGEST_DOCUMENT_LANGUAGE_MIN_LEADER_SHARE,
  INGEST_DOCUMENT_LANGUAGE_MIN_LETTERS,
  INGEST_QUOTE_LANGUAGE_MAX_HOST_SHARE
} from '../../../constants';
import { ITextBlock } from '../interfaces/text-block.interface';

/**
 * A contiguous run of blocks of one section and the language voted for it
 */
interface ISectionRun {
  /**
   * Index of the first block
   *
   * @var {number}
   */
  readonly start: number;

  /**
   * Index of the last block
   *
   * @var {number}
   */
  readonly end: number;

  /**
   * Language voted for the run; null when the run has too little text to trust
   *
   * @var {string | null}
   */
  readonly language: string | null;
}

/**
 * A letter of any script
 */
const LETTER = /\p{L}/gu;

/**
 * Number of letters in a text
 *
 * @param {string} text
 *
 * @returns {number}
 */
const letterCount = (text: string): number => text.match(LETTER)?.length ?? 0;

/**
 * Most frequent non-null value
 *
 * @param {(string | null)[]} values
 *
 * @returns {string | null}
 */
const mostCommon = (values: readonly (string | null)[]): string | null => {
  const counts = new Map<string, number>();

  for (const value of values) {
    if (value !== null) {
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }

  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/**
 * Languages the document is written in, each with its letters: the languages of blocks long enough to trust, each
 * with a meaningful share of the letters of the most used one. A block in another language that does not reach that
 * share (an English caption in a Romanian-Ukrainian manual) loses its language and takes the one of its section
 *
 * @param {(string | null)[]} raw Language detected for each block
 * @param {number[]} letters Letters of each block
 *
 * @returns {ReadonlyMap<string, number>}
 */
const documentLanguages = (raw: readonly (string | null)[], letters: readonly number[]): ReadonlyMap<string, number> => {
  const lettersByLanguage = new Map<string, number>();

  raw.forEach((language, index) => {
    const count = letters[index] ?? 0;

    if (language !== null && count >= INGEST_DOCUMENT_LANGUAGE_MIN_LETTERS) {
      lettersByLanguage.set(language, (lettersByLanguage.get(language) ?? 0) + count);
    }
  });

  const leaderLetters = Math.max(0, ...lettersByLanguage.values());

  return new Map([...lettersByLanguage].filter(([, count]) => count >= leaderLetters * INGEST_DOCUMENT_LANGUAGE_MIN_LEADER_SHARE));
};

/**
 * Language of one run from the letters each language has in it: the one with the most letters, unless the run has too
 * little text to trust. A quotation does not vote: a language that is small in the document next to another language
 * the run has a trusted amount of text in. Otherwise a long quotation would outvote a short section and give it —
 * the section's own text included — the language of the quotation
 *
 * @param {Map<string, number>} votes Letters of each language in the run
 * @param {Map<string, number>} documentLetters Letters of each language of the document
 *
 * @returns {string | null}
 */
const runLanguage = (votes: ReadonlyMap<string, number>, documentLetters: ReadonlyMap<string, number>): string | null => {
  const hosts = [...votes].filter(([, count]) => count >= INGEST_DOCUMENT_LANGUAGE_MIN_LETTERS).map(([language]) => language);
  const isQuotation = (language: string): boolean =>
    hosts.some(
      host =>
        host !== language && (documentLetters.get(language) ?? 0) < (documentLetters.get(host) ?? 0) * INGEST_QUOTE_LANGUAGE_MAX_HOST_SHARE
    );
  const [leader, leaderLetters = 0] = [...votes].filter(([language]) => !isQuotation(language)).sort((a, b) => b[1] - a[1])[0] ?? [];

  return leader !== undefined && leaderLetters >= INGEST_DOCUMENT_LANGUAGE_MIN_LETTERS ? leader : null;
};

/**
 * Contiguous runs of blocks with the same section, each with the language voted for it
 *
 * @param {ITextBlock[]} blocks
 * @param {(string | null)[]} detected
 * @param {number[]} letters
 * @param {Map<string, number>} documentLetters Letters of each language of the document
 *
 * @returns {ISectionRun[]}
 */
const sectionRuns = (
  blocks: readonly ITextBlock[],
  detected: readonly (string | null)[],
  letters: readonly number[],
  documentLetters: ReadonlyMap<string, number>
): ISectionRun[] => {
  const runs: ISectionRun[] = [];

  for (let start = 0; start < blocks.length;) {
    let end = start;

    while (end + 1 < blocks.length && blocks[end + 1]?.section === blocks[start]?.section) {
      end++;
    }

    const votes = new Map<string, number>();

    for (let index = start; index <= end; index++) {
      const language = detected[index];

      if (language) {
        votes.set(language, (votes.get(language) ?? 0) + Math.max(letters[index] ?? 0, 1));
      }
    }

    runs.push({ start, end, language: runLanguage(votes, documentLetters) });
    start = end + 1;
  }

  return runs;
};

/**
 * One language per contiguous run of blocks with the same section: the language with the most letters in the run.
 * A run with too little text to trust (a heading over pictures, the contents heading of the next language) takes the
 * language of the next trusted run — a heading introduces what follows — or of the previous one at the end
 *
 * @param {ITextBlock[]} blocks
 * @param {(string | null)[]} detected
 * @param {number[]} letters
 * @param {Map<string, number>} documentLetters Letters of each language of the document
 *
 * @returns {(string | null)[]}
 */
const voteBySectionRun = (
  blocks: readonly ITextBlock[],
  detected: readonly (string | null)[],
  letters: readonly number[],
  documentLetters: ReadonlyMap<string, number>
): (string | null)[] => {
  const runs = sectionRuns(blocks, detected, letters, documentLetters);
  const languages: (string | null)[] = [];

  runs.forEach((run, position) => {
    const next = runs.slice(position + 1).find(candidate => candidate.language !== null)?.language;
    const previous = runs.slice(0, position).findLast(candidate => candidate.language !== null)?.language;
    const language = run.language ?? next ?? previous ?? null;

    for (let index = run.start; index <= run.end; index++) {
      languages.push(language);
    }
  });

  return languages;
};

/**
 * Gives every structural block its language. Detection on a single block is noisy for close languages (Bulgarian
 * paragraphs read as Russian, a short Russian line as Ukrainian), so every contiguous run of blocks of one section
 * gets one language: the letter-weighted vote of its blocks. Multilingual manuals repeat their sections per language,
 * which makes the section the right unit. A quotation in another language stays with the section it is quoted in
 *
 * @param {ITextBlock[]} blocks
 * @param {(text: string) => string | null} detect Language of a text; null when it has too few letters to tell
 *
 * @returns {ITextBlock[]}
 */
export const assignBlockLanguages = (blocks: readonly ITextBlock[], detect: (text: string) => string | null): ITextBlock[] => {
  const letters = blocks.map(block => letterCount(block.text));
  const raw = blocks.map(block => detect(block.text));
  const trusted = documentLanguages(raw, letters);
  const detected = raw.map(language => (language !== null && (trusted.size === 0 || trusted.has(language)) ? language : null));
  const voted = voteBySectionRun(blocks, detected, letters, trusted);
  const fallback = mostCommon(detected);

  return blocks.map((block, index) => ({ ...block, language: voted[index] ?? fallback }));
};
