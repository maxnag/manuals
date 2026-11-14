import { render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';

import { navigate } from '../client/navigate';
import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import { AuthForm } from './auth-form';

jest.mock('../client/request');
jest.mock('../client/navigate');

/**
 * Text field by its label
 *
 * @param {string} label
 *
 * @returns {HTMLElement}
 */
const field = (label: string): HTMLElement => screen.getByLabelText(label);

/**
 * Fills the registration form; every field valid unless overridden
 *
 * @param {UserEvent} user
 * @param {Partial<Record<string, string>>} overrides
 *
 * @returns {Promise<void>}
 */
const fillRegistration = async (user: UserEvent, overrides: Partial<Record<string, string>> = {}): Promise<void> => {
  const values: Record<string, string> = {
    'First name': 'Jane',
    'Last name': 'Doe',
    Email: 'jane@example.com',
    Password: 'correct horse',
    'Repeat password': 'correct horse',
    ...overrides
  };

  for (const [label, value] of Object.entries(values)) {
    if (value) {
      await user.type(field(label), value);
    }
  }
};

describe('AuthForm (unit)', () => {
  beforeEach(() => {
    jest.mocked(request).mockReset();
    jest.mocked(navigate).mockReset();
  });

  describe('registration', () => {
    it('shows no errors before the first submit', () => {
      render(<AuthForm mode="register" />);

      expect(screen.queryByText(/^Enter your/)).not.toBeInTheDocument();
      expect(screen.getByText('At least 8 characters')).toBeInTheDocument();
    });

    it('marks every invalid field at once on submit, focuses the first one and sends nothing', async () => {
      const user = userEvent.setup();

      render(<AuthForm mode="register" />);
      await user.click(screen.getByRole('button', { name: 'Create account' }));

      expect(screen.getByText('Enter your first name')).toBeInTheDocument();
      expect(screen.getByText('Enter your last name')).toBeInTheDocument();
      expect(screen.getByText('Enter your email')).toBeInTheDocument();
      expect(screen.getByText('Choose a password')).toBeInTheDocument();
      expect(screen.getByText('Repeat the password')).toBeInTheDocument();
      expect(field('First name')).toHaveFocus();
      expect(field('First name')).toHaveAttribute('aria-invalid', 'true');
      expect(field('First name')).toHaveAccessibleDescription('Enter your first name');
      expect(request).not.toHaveBeenCalled();
    });

    it('checks a field once it is left, and clears the error as soon as it is fixed', async () => {
      const user = userEvent.setup();

      render(<AuthForm mode="register" />);
      await user.type(field('Email'), 'jane@');
      await user.tab();

      expect(screen.getByText('Enter a valid email, e.g. jane@example.com')).toBeInTheDocument();
      expect(screen.queryByText('Enter your first name')).not.toBeInTheDocument();

      await user.type(field('Email'), 'example.com');

      expect(screen.queryByText(/Enter a valid email/)).not.toBeInTheDocument();
    });

    it.each([
      ['a password shorter than 8 characters', { Password: 'short', 'Repeat password': 'short' }, 'At least 8 characters'],
      ['a repeat that differs', { 'Repeat password': 'correct horsE' }, 'Passwords do not match'],
      ['a blank first name', { 'First name': '   ' }, 'Enter your first name'],
      ['an email without a domain dot', { Email: 'jane@example' }, 'Enter a valid email, e.g. jane@example.com']
    ])('refuses %s', async (_name, overrides, message) => {
      const user = userEvent.setup();

      render(<AuthForm mode="register" />);
      await fillRegistration(user, overrides);
      await user.click(screen.getByRole('button', { name: 'Create account' }));

      expect(screen.getByText(message)).toBeInTheDocument();
      expect(request).not.toHaveBeenCalled();
    });

    it('sends one password, never the repeat, then loads the home page signed in', async () => {
      const user = userEvent.setup();

      jest.mocked(request).mockResolvedValue({ id: 'user-1' });
      render(<AuthForm mode="register" />);
      await fillRegistration(user, { Email: ' jane@example.com ' });
      await user.click(screen.getByRole('button', { name: 'Create account' }));

      const [path, init] = jest.mocked(request).mock.calls[0] ?? [];

      expect(path).toBe('auth/register');
      expect(JSON.parse(init?.body as string)).toEqual({
        email: 'jane@example.com',
        password: 'correct horse',
        first_name: 'Jane',
        last_name: 'Doe'
      });
      expect(navigate).toHaveBeenCalledWith('/');
    });

    it('shows a taken email under the email field until it is changed', async () => {
      const user = userEvent.setup();

      jest.mocked(request).mockRejectedValue(new RequestError(409, 'An account with this email already exists'));
      render(<AuthForm mode="register" />);
      await fillRegistration(user);
      await user.click(screen.getByRole('button', { name: 'Create account' }));

      expect(field('Email')).toHaveAccessibleDescription('An account with this email already exists');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      await user.type(field('Email'), 'x');

      expect(screen.queryByText('An account with this email already exists')).not.toBeInTheDocument();
    });
  });

  describe('sign-in', () => {
    it('asks only for email and password, without a length rule', async () => {
      const user = userEvent.setup();

      jest.mocked(request).mockResolvedValue({ id: 'user-1' });
      render(<AuthForm mode="login" />);

      expect(screen.queryByLabelText('First name')).not.toBeInTheDocument();
      expect(screen.queryByLabelText('Repeat password')).not.toBeInTheDocument();

      await user.type(field('Email'), 'jane@example.com');
      await user.type(field('Password'), 'short');
      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      expect(request).toHaveBeenCalledWith(
        'auth/login',
        expect.objectContaining({ body: '{"email":"jane@example.com","password":"short"}' })
      );
      expect(navigate).toHaveBeenCalledWith('/');
    });

    it('shows a refused sign-in above the button and lets the user try again', async () => {
      const user = userEvent.setup();

      jest.mocked(request).mockRejectedValue(new RequestError(401, 'Invalid email or password'));
      render(<AuthForm mode="login" />);
      await user.type(field('Email'), 'jane@example.com');
      await user.type(field('Password'), 'wrong');
      await user.click(screen.getByRole('button', { name: 'Sign in' }));

      expect(screen.getByRole('alert')).toHaveTextContent('Invalid email or password');
      expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('links to registration', () => {
      render(<AuthForm mode="login" />);

      expect(screen.getByRole('link', { name: 'Create one' })).toHaveAttribute('href', '/register');
    });

    it('links to the password reset; registration does not', () => {
      const { unmount } = render(<AuthForm mode="login" />);

      expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute('href', '/forgot-password');

      unmount();
      render(<AuthForm mode="register" />);

      expect(screen.queryByRole('link', { name: 'Forgot password?' })).not.toBeInTheDocument();
    });
  });
});
