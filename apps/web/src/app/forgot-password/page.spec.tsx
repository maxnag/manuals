import { render, screen } from '@testing-library/react';

import ForgotPasswordPage from './page';

jest.mock('../../client/request');

describe('ForgotPasswordPage (unit)', () => {
  it('is the "email me a reset link" form', () => {
    render(<ForgotPasswordPage />);

    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send the link' })).toBeInTheDocument();
  });
});
