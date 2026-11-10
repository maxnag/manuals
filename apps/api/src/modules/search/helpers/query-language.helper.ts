import { ILanguageScore } from '../../language/interfaces/language-score.interface';

/**
 * Language of a question from the detector's ranking. The detector is right on full sentences but on one or two words
 * the right language often ties with a neighbor ("пиролиз": bg 0.82 / uk 0.82); such a near tie is broken in favour of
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
