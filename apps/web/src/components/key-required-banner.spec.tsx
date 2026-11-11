import { render, screen } from '@testing-library/react';

import { KeyRequiredBanner } from './key-required-banner';

describe('KeyRequiredBanner (unit)', () => {
  it('says what the missing key blocks and links to the settings', () => {
    render(<KeyRequiredBanner action="upload manuals" />);

    expect(screen.getByRole('alert')).toHaveTextContent('Add your API key to upload manuals');
    expect(screen.getByRole('link', { name: 'Open settings' })).toHaveAttribute('href', '/settings');
  });
});
