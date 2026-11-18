import { render } from '@testing-library/react';

import { AnswerText } from './answer-text';

describe('AnswerText (unit)', () => {
  it('highlights citations of the context files and keeps the text around them', () => {
    const { container } = render(
      <AnswerText
        text="Error E-5 is the sensor [oven.pdf, p. 12]. Reset it [hob.md, Child lock][oven.pdf, p. 13]."
        files={['oven.pdf', 'hob.md']}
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
    const { container } = render(<AnswerText text="Press [Start] and see [other.pdf, p. 1]" files={['oven.pdf']} language={null} />);

    expect(container.querySelector('cite')).toBeNull();
    expect(container.textContent).toBe('Press [Start] and see [other.pdf, p. 1]');
  });

  it('renders markdown bold and keeps unmatched asterisks', () => {
    const { container } = render(<AnswerText text="**Fictio KO60** oven: 2 * 3 **not closed" files={[]} language={null} />);

    expect(container.querySelector('strong')?.textContent).toBe('Fictio KO60');
    expect(container.textContent).toBe('Fictio KO60 oven: 2 * 3 **not closed');
  });

  it('writes a Hebrew answer right to left and keeps each citation left to right inside it', () => {
    const { container } = render(<AnswerText text="תנור: 220 מעלות [oven.pdf, p. 41–42]." files={['oven.pdf']} language="he" />);
    const paragraph = container.querySelector('p');

    expect(paragraph).toHaveAttribute('dir', 'rtl');
    expect(paragraph).toHaveAttribute('lang', 'he');
    expect(container.querySelector('cite')).toHaveAttribute('dir', 'ltr');
  });

  it('writes a Russian answer left to right and leaves an answer of unknown language to the browser', () => {
    const { container: russian } = render(<AnswerText text="Духовка: 220 °C" files={[]} language="ru" />);
    const { container: unknown } = render(<AnswerText text="220 °C" files={[]} language={null} />);

    expect(russian.querySelector('p')).toHaveAttribute('dir', 'ltr');
    expect(unknown.querySelector('p')).toHaveAttribute('dir', 'auto');
    expect(unknown.querySelector('p')).not.toHaveAttribute('lang');
  });

  it('keeps line breaks of the answer', () => {
    const { container } = render(<AnswerText text={'Line one\n- item'} files={[]} language={null} />);

    expect(container.querySelector('p')).toHaveClass('whitespace-pre-wrap');
    expect(container.textContent).toBe('Line one\n- item');
  });
});
