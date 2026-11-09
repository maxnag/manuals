import { ICandidateChunk, IFusedChunk } from '../interfaces/search.interface';

/**
 * Reciprocal Rank Fusion: merges the rankings of several queries (the question and its translations) into one.
 * A chunk scores Σ 1 / (k + rank) over the rankings it appears in, so a chunk found by several queries rises above one
 * found by a single query. Only ranks are used: similarities of different queries are not on a comparable scale.
 * The best similarity over all queries is kept for the threshold check
 *
 * @param {ICandidateChunk[][]} rankings Each sorted nearest first
 * @param {number} k
 *
 * @returns {IFusedChunk[]} Best fused score first; ties go to the higher similarity
 */
export const fuseRankings = (rankings: readonly (readonly ICandidateChunk[])[], k: number): IFusedChunk[] => {
  const fused = new Map<string, IFusedChunk>();

  for (const ranking of rankings) {
    ranking.forEach((chunk, index) => {
      const contribution = 1 / (k + index + 1);
      const seen = fused.get(chunk.id);

      fused.set(
        chunk.id,
        seen
          ? { ...seen, score: Math.max(seen.score, chunk.score), rrfScore: seen.rrfScore + contribution }
          : { ...chunk, rrfScore: contribution }
      );
    });
  }

  return [...fused.values()].sort((a, b) => b.rrfScore - a.rrfScore || b.score - a.score);
};
