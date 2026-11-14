import { act, render, screen } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';

import { navigate } from '../client/navigate';
import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import { ResetPasswordForm } from './reset-password-form';

jest.mock('../client/request');
jest.mock('../client/navigate');

const PASSWORD = 'a brand new password';

/**
 * Types a valid new password into both fields
 *
 * @param {UserEvent} user
 *
 * @returns {Promise<void>}
 */
const fillPasswords = async (user: UserEvent): Promise<void> => {
  await user.type(screen.getByLabelText('New password'), PASSWORD);
  await user.type(screen.getByLabelText('Repeat password'), PASSWORD);
};

describe('ResetPasswordForm (unit)', () => {
  beforeEach(() => {
    jest.mocked(request).mockReset();
    jest.mocked(navigate).mockReset();
    window.location.hash = '#token=reset-token_1';
  });

  it('asks for the new password twice, with the length rule shown upfront', () => {
    render(<ResetPasswordForm />);

    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password');
    expect(screen.getByLabelText('Repeat password')).toBeInTheDocument();
    expect(screen.getByText('At least 8 characters')).toBeInTheDocument();
    expect(screen.getByText(/Every device signs out/)).toBeInTheDocument();
  });

  it('sends the token of the link with the new password, then loads the home page with the new session', async () => {
    const user = userEvent.setup();

    jest.mocked(request).mockResolvedValue({ id: 'user-1' });
    render(<ResetPasswordForm />);
    await fillPasswords(user);
    await user.click(screen.getByRole('button', { name: 'Set the password' }));

    expect(request).toHaveBeenCalledWith(
      'auth/reset-password',
      expect.objectContaining({ body: JSON.stringify({ token: 'reset-token_1', password: PASSWORD }) })
    );
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('sends nothing when the passwords are too short or differ', async () => {
    const user = userEvent.setup();

    render(<ResetPasswordForm />);
    await user.type(screen.getByLabelText('New password'), 'short');
    await user.type(screen.getByLabelText('Repeat password'), 'shorter');
    await user.click(screen.getByRole('button', { name: 'Set the password' }));

    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveFocus();
    expect(request).not.toHaveBeenCalled();
  });

  it('shows a dead link as a refusal with a way to request a new one, and stays on the page', async () => {
    const user = userEvent.setup();

    jest
      .mocked(request)
      .mockRejectedValue(new RequestError(400, 'This reset link is invalid or has expired: request a new one', 'invalid_reset_token'));
    render(<ResetPasswordForm />);
    await fillPasswords(user);
    await user.click(screen.getByRole('button', { name: 'Set the password' }));

    expect(screen.getByRole('alert')).toHaveTextContent('This reset link is invalid or has expired: request a new one');
    expect(screen.getByRole('button', { name: 'Set the password' })).toBeEnabled();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password');
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each([
    ['no fragment', ''],
    ['a fragment without the token', '#foo=bar'],
    ['an empty token', '#token=']
  ])('offers a new link instead of a form for a link with %s', (_name, hash) => {
    window.location.hash = hash;
    render(<ResetPasswordForm />);

    expect(screen.getByRole('heading', { name: 'This link is incomplete' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute('href', '/forgot-password');
    expect(screen.queryByLabelText('New password')).not.toBeInTheDocument();
  });

  it('picks up a token that arrives in the fragment after the page opened', () => {
    window.location.hash = '';
    render(<ResetPasswordForm />);

    act(() => {
      window.location.hash = '#token=late-token';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
  });
});
