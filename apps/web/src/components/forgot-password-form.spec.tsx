import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AUTH_PASSWORD_RESET_TTL_MINUTES } from '@manuals/shared';

import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import { ForgotPasswordForm } from './forgot-password-form';

jest.mock('../client/request');

describe('ForgotPasswordForm (unit)', () => {
  beforeEach(() => {
    jest.mocked(request).mockReset().mockResolvedValue(undefined);
  });

  it('asks for the email of the account and links back to sign-in', () => {
    render(<ForgotPasswordForm />);

    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });

  it('sends nothing without a valid email and points at the field', async () => {
    const user = userEvent.setup();

    render(<ForgotPasswordForm />);
    await user.click(screen.getByRole('button', { name: 'Send the link' }));

    expect(screen.getByText('Enter your email')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();
    expect(request).not.toHaveBeenCalled();
  });

  it('sends the trimmed email and then says where the link went, how long it works, without telling whether the account exists', async () => {
    const user = userEvent.setup();

    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('Email'), '  jane@example.com ');
    await user.click(screen.getByRole('button', { name: 'Send the link' }));

    expect(request).toHaveBeenCalledWith('auth/forgot-password', expect.objectContaining({ body: '{"email":"jane@example.com"}' }));
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByText('jane@example.com')).toBeInTheDocument();
    expect(screen.getByText(/has an account, a link to choose a new password/)).toHaveTextContent(
      `for ${AUTH_PASSWORD_RESET_TTL_MINUTES} minutes`
    );
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('"send it again" brings the form back with the email kept, ready to resend', async () => {
    const user = userEvent.setup();

    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('Email'), 'jane@example.com');
    await user.click(screen.getByRole('button', { name: 'Send the link' }));
    await user.click(screen.getByRole('button', { name: 'send it again' }));

    expect(screen.getByLabelText('Email')).toHaveValue('jane@example.com');

    await user.click(screen.getByRole('button', { name: 'Send the link' }));

    expect(request).toHaveBeenCalledTimes(2);
  });

  it('locks the form while sending', async () => {
    const user = userEvent.setup();

    jest.mocked(request).mockReturnValue(new Promise(() => undefined));
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('Email'), 'jane@example.com');
    await user.click(screen.getByRole('button', { name: 'Send the link' }));

    expect(screen.getByRole('button', { name: 'Please wait…' })).toBeDisabled();
    expect(screen.getByLabelText('Email')).toBeDisabled();
  });

  it('shows a refusal above the button and lets the user try again', async () => {
    const user = userEvent.setup();

    jest.mocked(request).mockRejectedValue(new RequestError(502, 'The API is unavailable'));
    render(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText('Email'), 'jane@example.com');
    await user.click(screen.getByRole('button', { name: 'Send the link' }));

    expect(screen.getByRole('alert')).toHaveTextContent('The API is unavailable');
    expect(screen.getByRole('button', { name: 'Send the link' })).toBeEnabled();
    expect(screen.queryByRole('heading', { name: 'Check your email' })).not.toBeInTheDocument();
  });
});
