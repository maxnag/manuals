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
 * Language of a question from the detector's ranking. The detector is right on full sentences but on one or two words
 * the right language often ties with a neighbor ("пиролиз": bg 0.82 / uk 0.82); such a near tie is broken in favor of
 * a language the documents are written in. A clear winner is kept even when no document has its language —
 * that is exactly the question that needs translating. The margin is inclusive; Number.EPSILON absorbs the rounding
 * of float subtraction (0.75 − 0.73 = 0.020000000000000018)
 *
 * @param {ILanguageScore[]} ranking Best first
 * @param {string[]} documentLanguages
 * @param {number} tieMargin
 *
 * @returns {string | null} Null when the question is too short to tell
 */
export const pickQueryLanguage = (
  ranking: readonly ILanguageScore[],
  documentLanguages: readonly string[],
  tieMargin: number
): string | null => {
  const [best] = ranking;

  if (best === undefined) {
    return null;
  }

  if (documentLanguages.includes(best.language)) {
    return best.language;
  }

  const tiedDocumentLanguage = ranking.find(
    candidate => documentLanguages.includes(candidate.language) && best.score - candidate.score <= tieMargin + Number.EPSILON
  );

  return tiedDocumentLanguage?.language ?? best.language;
};
