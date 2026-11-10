import { render, screen } from '@testing-library/react';

import { ScoreBar } from './score-bar';

describe('ScoreBar (unit)', () => {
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
