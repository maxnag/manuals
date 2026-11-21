import { ChunkTypeEnum } from '@manuals/shared';

import { ICandidateChunk } from '../interfaces/search.interface';
import { rankByCodeMatch } from './code-match.helper';

/**
 * Candidate with the given text and similarity
 */
const candidate = (id: string, content: string, score = 0.5): ICandidateChunk => ({
  id,
  documentId: 'doc',
  sourceFile: 'oven.md',
  title: null,
  categories: ['oven'],
  appliance: null,
  content,
  language: 'ru',
  pageFrom: null,
  pageTo: null,
  section: null,
  chunkType: ChunkTypeEnum.TABLE,
  score,
  embedding: [1, 0]
});

describe('rankByCodeMatch() (unit)', () => {
  it('ranks only the candidates that contain a code of the question', () => {
    const ranking = rankByCodeMatch(
      [
        [
          candidate('microwave', '| E-1 | … |\n| E-3 | Tür nicht geschlossen |', 0.61),
          candidate('oven', '| E-5 | Датчик температуры |', 0.57)
        ]
      ],
      ['E5']
    );

    expect(ranking.map(chunk => chunk.id)).toEqual(['oven']);
  });

  it('compares codes in canonical form: dash, space and a Cyrillic look-alike do not matter', () => {
    const ranking = rankByCodeMatch(
      [
        [
          candidate('dash', 'Error E-15'),
          candidate('space', 'Error E 15'),
          candidate('cyrillic', 'Код Е15'),
          candidate('cyrillic-word', 'нагрев С 15 минут'),
          candidate('other', 'E16')
        ]
      ],
      ['E15']
    );

    expect(ranking.map(chunk => chunk.id)).toEqual(['dash', 'space', 'cyrillic']);
  });

  it('puts candidates with more of the codes first, then the more similar ones', () => {
    const ranking = rankByCodeMatch(
      [[candidate('one-similar', 'E-3', 0.9), candidate('both', 'E-3 and E-5', 0.4), candidate('one-less', 'E-5', 0.6)]],
      ['E3', 'E5']
    );

    expect(ranking.map(chunk => chunk.id)).toEqual(['both', 'one-similar', 'one-less']);
  });

  it('lists a candidate found by several queries once, with its best similarity', () => {
    const ranking = rankByCodeMatch([[candidate('a', 'E-5', 0.4)], [candidate('a', 'E-5', 0.7), candidate('b', 'E-5', 0.6)]], ['E5']);

    expect(ranking.map(chunk => [chunk.id, chunk.score])).toEqual([
      ['a', 0.7],
      ['b', 0.6]
    ]);
  });

  it('is empty when the question has no codes or no candidate contains them', () => {
    const rankings = [[candidate('a', 'E-5')]];

    expect(rankByCodeMatch(rankings, [])).toEqual([]);
    expect(rankByCodeMatch(rankings, ['E7'])).toEqual([]);
  });
});
