import { IFusedChunk, IRankedChunk } from '../interfaces/search.interface';

/**
 * Cosine similarity of two vectors of the same model
 *
 * @param {number[]} a
 * @param {number[]} b
 *
 * @returns {number} 0 when either vector is zero
 */
const cosineSimilarity = (a: readonly number[], b: readonly number[]): number => {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  a.forEach((value, index) => {
    const other = b[index] ?? 0;

    dot += value * other;
    normA += value * value;
    normB += other * other;
  });

  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
};

/**
 * Whether a chunk is a translation of the passage a group stands for: its language is new to the group and its vector
 * is close to the group's best-ranked member. Compared with that member only, so groups do not grow by chaining
 *
 * @param {IFusedChunk} chunk
 * @param {IFusedChunk[]} group
 * @param {number} minSimilarity
 *
 * @returns {boolean}
 */
const isTranslationOf = (chunk: IFusedChunk, group: readonly IFusedChunk[], minSimilarity: number): boolean => {
  const [anchor] = group;

  return (
    anchor !== undefined &&
    chunk.language !== null &&
    group.every(member => member.language !== null && member.language !== chunk.language) &&
    cosineSimilarity(anchor.embedding, chunk.embedding) >= minSimilarity
  );
};

/**
 * One chunk per group: the one in the preferred language when the group has it, otherwise the best-ranked one.
 * The group keeps the rank of its best member
 *
 * @param {IFusedChunk[]} group
 * @param {string | undefined} preferredLanguage
 *
 * @returns {IRankedChunk}
 */
const toRepresentative = ([anchor, ...rest]: readonly [IFusedChunk, ...IFusedChunk[]], preferredLanguage?: string): IRankedChunk => {
  const members = [anchor, ...rest];
  const chosen = preferredLanguage === undefined ? anchor : (members.find(member => member.language === preferredLanguage) ?? anchor);
  const { embedding: _embedding, ...chunk } = chosen;

  return {
    ...chunk,
    rrfScore: anchor.rrfScore,
    duplicateIds: members.filter(member => member !== chosen).map(member => member.id)
  };
};

/**
 * Collapses translations of the same passage — a multilingual manual says the same thing in many languages, and those
 * copies would otherwise fill the whole top-k. Translations are recognised by vector similarity, not by section or page:
 * headings are translated and every language has its own pages and even its own file
 *
 * @param {IFusedChunk[]} chunks Best first
 * @param {number} minSimilarity Similarity from which two chunks in different languages count as translations
 * @param {string} preferredLanguage Language of the question
 *
 * @returns {IRankedChunk[]} One chunk per passage, in the order of the passages
 */
export const collapseTranslations = (chunks: readonly IFusedChunk[], minSimilarity: number, preferredLanguage?: string): IRankedChunk[] => {
  const groups: [IFusedChunk, ...IFusedChunk[]][] = [];

  for (const chunk of chunks) {
    const group = groups.find(members => isTranslationOf(chunk, members, minSimilarity));

    if (group) {
      group.push(chunk);
    } else {
      groups.push([chunk]);
    }
  }

  return groups.map(group => toRepresentative(group, preferredLanguage));
};
