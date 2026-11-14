import { render, screen } from '@testing-library/react';

import ResetPasswordPage, { metadata } from './page';

jest.mock('../../client/request');

describe('ResetPasswordPage (unit)', () => {
  it('sends no Referer, so the address of the page goes nowhere', () => {
    expect(metadata.referrer).toBe('no-referrer');
  });

  it('is the new password form of the link', () => {
    window.location.hash = '#token=reset-token';
    render(<ResetPasswordPage />);

    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
  });
});
