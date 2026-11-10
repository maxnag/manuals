import { render, screen } from '@testing-library/react';

import type { ISource } from '@manuals/shared';

import { ScoreBar, SourceList, sourcePlace } from './source-list';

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

describe('source-list (unit)', () => {
  describe('sourcePlace', () => {
    it('gives the page of a PDF, the section of a file without pages, or nothing', () => {
      expect(sourcePlace(source())).toBe('p. 12');
      expect(sourcePlace(source({ page: null }))).toBe('6. Error codes');
      expect(sourcePlace(source({ page: null, section: null }))).toBe('');
    });
  });

  describe('ScoreBar', () => {
    it.each([
      [0.734, '73%', '0.73'],
      [1.2, '100%', '1.20'],
      [-0.1, '0%', '-0.10']
    ])('shows %f as a %s bar, clamped, and the number', (score, width, label) => {
      const { container } = render(<ScoreBar score={score} />);

      expect(container.querySelector('[style]')).toHaveStyle({ width });
      expect(screen.getByText(label)).toBeInTheDocument();
    });
  });

  describe('SourceList', () => {
    it('lists file, place, language and score of every source', () => {
      render(<SourceList sources={[source(), source({ source_file: 'hob.md', page: null, section: 'Child lock', language: null })]} />);

      expect(screen.getAllByRole('listitem')).toHaveLength(2);
      expect(screen.getByText('oven.pdf')).toBeInTheDocument();
      expect(screen.getByText('p. 12')).toBeInTheDocument();
      expect(screen.getByTitle('Ukrainian')).toHaveTextContent('uk');
      expect(screen.getByText('Child lock')).toBeInTheDocument();
    });
  });
});
