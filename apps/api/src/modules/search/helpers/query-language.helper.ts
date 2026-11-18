import { ILanguageScore } from '../../language/interfaces/language-score.interface';
import { ILanguageUsage } from '../interfaces/language-usage.interface';

/**
 * Languages the documents are written in, the most used first: those with a meaningful share of the chunks of the most
 * used one. A language of a few stray chunks (a quotation, a detector mistake) is left out — otherwise a question in it
 * would count as "asked in a language of the documents" and would not be translated
 *
 * @param {ILanguageUsage[]} usage Most used first
 * @param {number} minLeaderShare
 *
 * @returns {string[]}
 */
export const pickDocumentLanguages = (usage: readonly ILanguageUsage[], minLeaderShare: number): string[] => {
  const leaderChunks = usage[0]?.chunks ?? 0;

  return usage.filter(({ chunks }) => chunks >= leaderChunks * minLeaderShare).map(({ language }) => language);
};

/**
 * Letters each East Slavic alphabet lacks; a text that contains one of them is not written in that language.
 * Russian has no і ї є ґ ў, Ukrainian has no ы э ъ ё ў, Belarusian has no и щ ъ ї є ґ
 */
const EAST_SLAVIC_FOREIGN_LETTERS: Readonly<Record<string, RegExp>> = {
  ru: /[іїєґў]/iu,
  uk: /[ыэъёў]/iu,
  be: /[ищъїєґ]/iu
};

/**
 * Whether a text can be written in a language as far as its letters tell: false only for an East Slavic language whose
 * alphabet lacks a letter of the text. Only letters present in the text count — their absence proves nothing:
 * a Ukrainian sentence of twenty letters often has no і ї є at all ("Як розморозити холодильник?")
 *
 * @param {string} language ISO 639-1 code
 * @param {string} text
 *
 * @returns {boolean}
 */
const fitsAlphabet = (language: string, text: string): boolean => !EAST_SLAVIC_FOREIGN_LETTERS[language]?.test(text);

/**
 * Language of a text from the detector's ranking. Close languages often score within a few hundredths of each other —
 * on one or two words ("пиролиз": bg 0.82 / uk 0.82) and between Russian, Ukrainian and Belarusian even on full
 * sentences (ru / uk 0.839 / 0.829 on a Russian one). Such a near tie is broken in two steps: a language whose alphabet
 * lacks a letter of the text drops out, then a preferred language wins over the best remaining one. A clear winner is
 * kept whatever the hint — a question in a language no document has is exactly the one that needs translating.
 * The margin is inclusive; Number.EPSILON absorbs the rounding of float subtraction (0.75 − 0.73 = 0.020000000000000018)
 *
 * @param {string} text
 * @param {ILanguageScore[]} ranking Best first
 * @param {string[]} preferred Languages that win a near tie, e.g. those of the documents; empty for no hint
 * @param {number} tieMargin
 *
 * @returns {string | null} Null when the text is too short to tell
 */
export const pickTextLanguage = (
  text: string,
  ranking: readonly ILanguageScore[],
  preferred: readonly string[],
  tieMargin: number
): string | null => {
  const [best] = ranking;

  if (best === undefined) {
    return null;
  }

  const tied = ranking.filter(
    candidate => best.score - candidate.score <= tieMargin + Number.EPSILON && fitsAlphabet(candidate.language, text)
  );

  return (tied.find(candidate => preferred.includes(candidate.language)) ?? tied[0] ?? best).language;
};
