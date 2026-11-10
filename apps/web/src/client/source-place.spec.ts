import type { ISource } from '@manuals/shared';

import { sourcePlace } from './source-place';

/**
 * Source with overrides
 *
 * @param {Partial<ISource>} overrides
 *
 * @returns {ISource}
 */
const source = (overrides: Partial<ISource> = {}): ISource => ({
  source_file: 'oven.pdf',
  page: 12,
  section: '6. Error codes',
  category: 'oven',
  language: 'uk',
  score: 0.734,
  ...overrides
});

describe('sourcePlace (unit)', () => {
  it('gives the page of a PDF, the section of a file without pages, or nothing', () => {
    expect(sourcePlace(source())).toBe('p. 12');
    expect(sourcePlace(source({ page: null }))).toBe('6. Error codes');
    expect(sourcePlace(source({ page: null, section: null }))).toBe('');
  });
});
