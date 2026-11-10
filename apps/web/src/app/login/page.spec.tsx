import { render, screen } from '@testing-library/react';

import LoginPage from './page';

jest.mock('../../client/request');

describe('LoginPage (unit)', () => {
  it('is the sign-in form: email and password only, with a link to registration', () => {
    render(<LoginPage />);

    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.queryByLabelText('First name')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create one' })).toHaveAttribute('href', '/register');
  });
});
