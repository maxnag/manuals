import { ChunkTypeEnum } from '@manuals/shared';

import { ICandidateChunk } from '../interfaces/search.interface';
import { fuseRankings } from './rank-fusion.helper';

const K = 60;

/**
 * Candidate with the given id and similarity
 */
const candidate = (id: string, score = 0.5): ICandidateChunk => ({
  id,
  documentId: 'doc',
  sourceFile: 'oven.md',
  title: null,
  categories: ['oven'],
  appliance: null,
  content: `chunk ${id}`,
  language: 'en',
  pageFrom: null,
  pageTo: null,
  section: null,
  chunkType: ChunkTypeEnum.TEXT,
  score,
  embedding: [1, 0, 0]
});

describe('fuseRankings() (unit)', () => {
  it('scores one ranking as 1 / (k + rank) and keeps its order', () => {
    const fused = fuseRankings([[candidate('a'), candidate('b')]], K);

    expect(fused.map(chunk => chunk.id)).toEqual(['a', 'b']);
    expect(fused[0]?.rrfScore).toBeCloseTo(1 / 61);
    expect(fused[1]?.rrfScore).toBeCloseTo(1 / 62);
  });

  it('ranks a chunk found by two queries above one found first by a single query', () => {
    const fused = fuseRankings(
      [
        [candidate('only-first'), candidate('both')],
        [candidate('other'), candidate('both')]
      ],
      K
    );

    expect(fused[0]?.id).toBe('both');
    expect(fused[0]?.rrfScore).toBeCloseTo(2 / 62);
  });

  it('keeps the best similarity of a chunk over all queries', () => {
    const fused = fuseRankings([[candidate('a', 0.4)], [candidate('a', 0.7)], [candidate('a', 0.5)]], K);

    expect(fused).toHaveLength(1);
    expect(fused[0]?.score).toBeCloseTo(0.7);
  });

  it('breaks rank ties by similarity', () => {
    const fused = fuseRankings([[candidate('low', 0.3)], [candidate('high', 0.9)]], K);

    expect(fused.map(chunk => chunk.id)).toEqual(['high', 'low']);
  });

  it('returns nothing for no rankings or empty rankings', () => {
    expect(fuseRankings([], K)).toEqual([]);
    expect(fuseRankings([[], []], K)).toEqual([]);
  });
});
