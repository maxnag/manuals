import type { ISource } from '@manuals/shared';

import { citationTarget } from './citation-target';

/**
 * Fragment of the context with overrides
 */
const source = (overrides: Partial<ISource>): ISource => ({
  document_id: 'oven-id',
  source_file: 'oven.pdf',
  page: 12,
  section: '5. Use',
  categories: ['oven'],
  appliance: null,
  language: 'en',
  score: 0.7,
  ...overrides
});

describe('citationTarget (unit)', () => {
  it('points a page citation to the manual of the fragment at the cited page', () => {
    const oven = source({});

    expect(citationTarget('oven.pdf, p. 14', [oven])).toEqual({ source: oven, place: { page: 14, section: null } });
  });

  it('takes the first page of a page range', () => {
    expect(citationTarget('oven.pdf, p. 41–42', [source({})])?.place).toEqual({ page: 41, section: null });
  });

  it('reads the page in any language of the answer', () => {
    expect(citationTarget('oven.pdf, S. 7', [source({})])?.place).toEqual({ page: 7, section: null });
    expect(citationTarget('oven.pdf, стр. 9', [source({})])?.place).toEqual({ page: 9, section: null });
  });

  it('falls back to the page of the fragment when the citation names none', () => {
    expect(citationTarget('oven.pdf', [source({ page: 12 })])?.place).toEqual({ page: 12, section: null });
  });

  it('points a citation of a format without pages to the section of the fragment, even if the section has numbers', () => {
    const hob = source({ document_id: 'hob-id', source_file: 'hob.md', page: null, section: '5.11 Child lock' });

    expect(citationTarget('hob.md, 5.11 Child lock', [hob])).toEqual({ source: hob, place: { page: null, section: '5.11 Child lock' } });
  });

  it('is null for a bracket that names no file of the context', () => {
    expect(citationTarget('Start', [source({})])).toBeNull();
    expect(citationTarget('other.pdf, p. 1', [source({})])).toBeNull();
    expect(citationTarget('oven.pdf, p. 1', [])).toBeNull();
  });

  it('takes the longest file name that matches, so a shorter name does not catch a longer one', () => {
    const short = source({ document_id: 'short-id', source_file: 'oven.pdf' });
    const long = source({ document_id: 'long-id', source_file: 'oven.pdf.backup.pdf' });

    expect(citationTarget('oven.pdf.backup.pdf, p. 3', [short, long])?.source.document_id).toBe('long-id');
    expect(citationTarget('oven.pdf, p. 3', [short, long])?.source.document_id).toBe('short-id');
  });

  it('of two manuals with the same file name, takes the one with a fragment on the cited page', () => {
    const first = source({ document_id: 'first-id', page: 3 });
    const second = source({ document_id: 'second-id', page: 14 });

    expect(citationTarget('oven.pdf, p. 14', [first, second])?.source.document_id).toBe('second-id');
    expect(citationTarget('oven.pdf, p. 99', [first, second])?.source.document_id).toBe('first-id');
  });
});
