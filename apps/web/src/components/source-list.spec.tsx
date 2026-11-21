import { render, screen } from '@testing-library/react';

import type { ISource } from '@manuals/shared';

import { SourceList } from './source-list';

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

describe('SourceList (unit)', () => {
  it('lists file, place, language and score of every source', () => {
    render(<SourceList sources={[source(), source({ source_file: 'hob.md', page: null, section: 'Child lock', language: null })]} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('oven.pdf')).toBeInTheDocument();
    expect(screen.getByText('p. 12')).toBeInTheDocument();
    expect(screen.getByTitle('Fragment language: Ukrainian')).toHaveTextContent('uk');
    expect(screen.getByText('Child lock')).toBeInTheDocument();
  });
});
