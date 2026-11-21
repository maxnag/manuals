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
  document_id: '7c9e2f1a-58b4-4d1e-9a63-2f0c1d8e4b17',
  source_file: 'oven.pdf',
  page: 12,
  section: '6. Error codes',
  categories: ['oven'],
  appliance: null,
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
