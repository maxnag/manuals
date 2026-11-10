import { render } from '@testing-library/react';

import { AnswerText } from './answer-text';

describe('AnswerText (unit)', () => {
  it('highlights citations of the context files and keeps the text around them', () => {
    const { container } = render(
      <AnswerText
        text="Error E-5 is the sensor [oven.pdf, p. 12]. Reset it [hob.md, Child lock][oven.pdf, p. 13]."
        files={['oven.pdf', 'hob.md']}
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
    const { container } = render(<AnswerText text="Press [Start] and see [other.pdf, p. 1]" files={['oven.pdf']} />);

    expect(container.querySelector('cite')).toBeNull();
    expect(container.textContent).toBe('Press [Start] and see [other.pdf, p. 1]');
  });

  it('renders markdown bold and keeps unmatched asterisks', () => {
    const { container } = render(<AnswerText text="**Fictio KO60** oven: 2 * 3 **not closed" files={[]} />);

    expect(container.querySelector('strong')?.textContent).toBe('Fictio KO60');
    expect(container.textContent).toBe('Fictio KO60 oven: 2 * 3 **not closed');
  });

  it('keeps line breaks of the answer', () => {
    const { container } = render(<AnswerText text={'Line one\n- item'} files={[]} />);

    expect(container.querySelector('p')).toHaveClass('whitespace-pre-wrap');
    expect(container.textContent).toBe('Line one\n- item');
  });
});
