import { ChunkTypeEnum } from '@manuals/shared';

import { IFusedChunk } from '../interfaces/search.interface';
import { collapseTranslations } from './translation-dedup.helper';

const THRESHOLD = 0.86;

/**
 * Fused chunk; candidates are passed best first, as the fusion returns them
 */
const fused = (id: string, language: string | null, embedding: number[], rrfScore = 0.01): IFusedChunk => ({
  id,
  documentId: 'doc',
  sourceFile: 'microwave.md',
  title: null,
  categories: ['microwave'],
  appliance: null,
  content: `chunk ${id}`,
  language,
  pageFrom: null,
  pageTo: null,
  section: null,
  chunkType: ChunkTypeEnum.TEXT,
  score: 0.8,
  embedding,
  rrfScore
});

/**
 * Unit vector at an angle (radians) from [1, 0]: cos(angle) is its similarity to [1, 0]
 */
const at = (angle: number): number[] => [Math.cos(angle), Math.sin(angle)];

/**
 * Angle whose cosine is the given similarity
 */
const similarTo = (similarity: number): number[] => at(Math.acos(similarity));

describe('collapseTranslations() (unit)', () => {
  it('collapses chunks in different languages at or above the threshold into one', () => {
    const result = collapseTranslations(
      [fused('en', 'en', [1, 0], 0.03), fused('de', 'de', similarTo(0.93), 0.02), fused('ru', 'ru', similarTo(0.86), 0.01)],
      THRESHOLD
    );

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: 'en', rrfScore: 0.03, duplicateIds: ['de', 'ru'] });
    expect(result[0]).not.toHaveProperty('embedding');
  });

  it('keeps chunks below the threshold apart', () => {
    const result = collapseTranslations([fused('en', 'en', [1, 0]), fused('de', 'de', similarTo(0.85))], THRESHOLD);

    expect(result.map(chunk => chunk.id)).toEqual(['en', 'de']);
  });

  it('never collapses chunks of the same language, however similar: a translation is in another language', () => {
    const result = collapseTranslations([fused('a', 'en', [1, 0]), fused('b', 'en', [1, 0])], THRESHOLD);

    expect(result.map(chunk => chunk.id)).toEqual(['a', 'b']);
  });

  it('keeps one chunk per language in a group: a second chunk in a language the group has starts its own', () => {
    const result = collapseTranslations(
      [fused('en', 'en', [1, 0]), fused('de-1', 'de', similarTo(0.95)), fused('de-2', 'de', similarTo(0.9))],
      THRESHOLD
    );

    expect(result.map(chunk => chunk.id)).toEqual(['en', 'de-2']);
  });

  it('does not collapse chunks of unknown language', () => {
    const result = collapseTranslations([fused('en', 'en', [1, 0]), fused('unknown', null, [1, 0])], THRESHOLD);

    expect(result.map(chunk => chunk.id)).toEqual(['en', 'unknown']);
  });

  it('keeps the chunk in the language of the question and the rank of the best member', () => {
    const result = collapseTranslations(
      [fused('en', 'en', [1, 0], 0.03), fused('ru', 'ru', similarTo(0.9), 0.01), fused('other', 'en', at(Math.PI / 2), 0.02)],
      THRESHOLD,
      'ru'
    );

    expect(result.map(chunk => [chunk.id, chunk.rrfScore])).toEqual([
      ['ru', 0.03],
      ['other', 0.02]
    ]);
    expect(result[0]?.duplicateIds).toEqual(['en']);
  });

  it('falls back to the best-ranked member when the group has no chunk in the language of the question', () => {
    const result = collapseTranslations([fused('en', 'en', [1, 0]), fused('de', 'de', similarTo(0.9))], THRESHOLD, 'pl');

    expect(result[0]).toMatchObject({ id: 'en', duplicateIds: ['de'] });
  });

  it('compares with the best member only, so a group does not grow by chaining', () => {
    const result = collapseTranslations(
      [fused('en', 'en', at(0)), fused('de', 'de', at(Math.acos(0.9))), fused('ru', 'ru', at(2 * Math.acos(0.9)))],
      THRESHOLD
    );

    expect(result.map(chunk => chunk.id)).toEqual(['en', 'ru']);
  });

  it('returns nothing for no chunks', () => {
    expect(collapseTranslations([], THRESHOLD, 'ru')).toEqual([]);
  });
});
