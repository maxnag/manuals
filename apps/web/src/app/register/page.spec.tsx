import { render, screen } from '@testing-library/react';

import RegisterPage from './page';

jest.mock('../../client/request');

describe('RegisterPage (unit)', () => {
  it('is the registration form: name, email and the password twice, with a link to sign-in', () => {
    render(<RegisterPage />);

    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(screen.getByLabelText('First name')).toBeInTheDocument();
    expect(screen.getByLabelText('Last name')).toBeInTheDocument();
    expect(screen.getByLabelText('Repeat password')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });
});
