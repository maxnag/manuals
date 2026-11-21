import { render } from '@testing-library/react';

import type { ISource } from '@manuals/shared';

import { AnswerText } from './answer-text';

const contextOf = (...files: string[]): ISource[] =>
  files.map(file => ({
    document_id: '7c9e2f1a-58b4-4d1e-9a63-2f0c1d8e4b17',
    source_file: file,
    page: file.endsWith('.pdf') ? 12 : null,
    section: null,
    categories: ['oven'],
    appliance: null,
    language: 'en',
    score: 0.8
  }));

describe('AnswerText (unit)', () => {
  it('highlights citations of the context files and keeps the text around them', () => {
    const { container } = render(
      <AnswerText
        text="Error E-5 is the sensor [oven.pdf, p. 12]. Reset it [hob.md, Child lock][oven.pdf, p. 13]."
        sources={contextOf('oven.pdf', 'hob.md')}
        language={null}
      />
    );

    expect([...container.querySelectorAll('cite')].map(cite => cite.textContent)).toEqual([
      'oven.pdf, p. 12',
      'hob.md, Child lock',
      'oven.pdf, p. 13'
    ]);
    expect(container.textContent).toBe('Error E-5 is the sensor oven.pdf, p. 12. Reset it hob.md, Child lockoven.pdf, p. 13.');
  });

  it('leaves brackets that are not citations as plain text', () => {
    const { container } = render(
      <AnswerText text="Press [Start] and see [other.pdf, p. 1]" sources={contextOf('oven.pdf')} language={null} />
    );

    expect(container.querySelector('cite')).toBeNull();
    expect(container.textContent).toBe('Press [Start] and see [other.pdf, p. 1]');
  });

  it('renders markdown bold and keeps unmatched asterisks', () => {
    const { container } = render(<AnswerText text="**Fictio KO60** oven: 2 * 3 **not closed" sources={[]} language={null} />);

    expect(container.querySelector('strong')?.textContent).toBe('Fictio KO60');
    expect(container.textContent).toBe('Fictio KO60 oven: 2 * 3 **not closed');
  });

  it('writes a Hebrew answer right to left and keeps each citation left to right inside it', () => {
    const { container } = render(<AnswerText text="תנור: 220 מעלות [oven.pdf, p. 41–42]." sources={contextOf('oven.pdf')} language="he" />);
    const paragraph = container.querySelector('p');

    expect(paragraph).toHaveAttribute('dir', 'rtl');
    expect(paragraph).toHaveAttribute('lang', 'he');
    expect(container.querySelector('cite')).toHaveAttribute('dir', 'ltr');
  });

  it('writes a Russian answer left to right and leaves an answer of unknown language to the browser', () => {
    const { container: russian } = render(<AnswerText text="Духовка: 220 °C" sources={[]} language="ru" />);
    const { container: unknown } = render(<AnswerText text="220 °C" sources={[]} language={null} />);

    expect(russian.querySelector('p')).toHaveAttribute('dir', 'ltr');
    expect(unknown.querySelector('p')).toHaveAttribute('dir', 'auto');
    expect(unknown.querySelector('p')).not.toHaveAttribute('lang');
  });

  it('keeps line breaks of the answer', () => {
    const { container } = render(<AnswerText text={'Line one\n- item'} sources={[]} language={null} />);

    expect(container.querySelector('p')).toHaveClass('whitespace-pre-wrap');
    expect(container.textContent).toBe('Line one\n- item');
  });
});
