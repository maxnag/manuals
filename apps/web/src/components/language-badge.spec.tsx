import { render, screen } from '@testing-library/react';

import { LanguageBadge } from './language-badge';

describe('LanguageBadge (unit)', () => {
  it('shows the code with the language name on hover', () => {
    render(<LanguageBadge code="uk" />);

    expect(screen.getByText('uk')).toHaveAttribute('title', 'Ukrainian');
  });

  it('keeps the code as the name of a code the browser does not know', () => {
    render(<LanguageBadge code="not-a-language" />);

    expect(screen.getByText('not-a-language')).toHaveAttribute('title', 'not-a-language');
  });
});
