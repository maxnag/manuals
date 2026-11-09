import { extractErrorCodes } from '../../../helpers/error-code.helper';
import { ICandidateChunk } from '../interfaces/search.interface';

/**
 * Lexical ranking for questions that mention codes ("E-5", "Е15"): the candidates whose text contains those codes,
 * most matched codes first, then by similarity. Embeddings see "a table of error codes" but not which code is in it —
 * E-5 and E-3 tables score almost the same — so this ranking joins the fusion as one more list. Codes are compared
 * in canonical form by the same function ingestion and post-validation use. Only the candidates already found by the
 * vector search are ranked: code tables reliably get there, a missing code is the job of hybrid search
 *
 * @param {ICandidateChunk[][]} rankings Vector rankings of all queries
 * @param {string[]} codes Canonical codes of the question
 *
 * @returns {ICandidateChunk[]} Empty when the question has no codes or no candidate contains them
 */
export const rankByCodeMatch = (rankings: readonly (readonly ICandidateChunk[])[], codes: readonly string[]): ICandidateChunk[] => {
  if (codes.length === 0) {
    return [];
  }

  const wanted = new Set(codes);
  const matched = new Map<string, { readonly chunk: ICandidateChunk; readonly matches: number }>();

  for (const chunk of rankings.flat()) {
    const seen = matched.get(chunk.id);

    if (seen) {
      if (chunk.score > seen.chunk.score) {
        matched.set(chunk.id, { ...seen, chunk });
      }

      continue;
    }

    const matches = extractErrorCodes(chunk.content).filter(code => wanted.has(code)).length;

    if (matches > 0) {
      matched.set(chunk.id, { chunk, matches });
    }
  }

  return [...matched.values()].sort((a, b) => b.matches - a.matches || b.chunk.score - a.chunk.score).map(({ chunk }) => chunk);
};
