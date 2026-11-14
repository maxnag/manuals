'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { AUTH_EMAIL_MAX_LENGTH, AUTH_PASSWORD_RESET_TTL_MINUTES } from '@manuals/shared';

import { AUTH_LOGIN_PATH } from '../constants';
import { useForgotPasswordForm } from '../hooks/use-forgot-password-form';
import { AuthCard } from './auth-card';
import { FormAlert } from './form-alert';
import { FormField } from './form-field';

/**
 * "Email me a reset link" form. Once sent it says the same for every address, as the API does: whether an account
 * exists is never shown
 *
 * @returns {ReactNode}
 */
export const ForgotPasswordForm = (): ReactNode => {
  const { busy, formError, field, submit, sentTo, sendAgain } = useForgotPasswordForm();

  if (sentTo !== null) {
    return (
      <AuthCard title="Check your email">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          If <span className="font-medium text-zinc-900 dark:text-zinc-100">{sentTo}</span> has an account, a link to choose a new password
          is on its way. It works once, for {AUTH_PASSWORD_RESET_TTL_MINUTES} minutes.
        </p>
        <p className="mt-4 text-center text-sm text-zinc-500">
          Nothing came? Check the spam folder or{' '}
          <button type="button" onClick={sendAgain} className="text-zinc-900 underline dark:text-zinc-100">
            send it again
          </button>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Reset your password">
      <form noValidate onSubmit={event => void submit(event)}>
        <fieldset disabled={busy} className="space-y-3">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Enter the email of your account and we will send you a link.</p>
          <FormField label="Email" type="email" autoComplete="email" maxLength={AUTH_EMAIL_MAX_LENGTH} {...field('email')} />
          {formError && <FormAlert>{formError}</FormAlert>}
          <button
            type="submit"
            className="w-full rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
            {busy ? 'Please wait…' : 'Send the link'}
          </button>
        </fieldset>
      </form>
      <p className="mt-4 text-center text-sm text-zinc-500">
        Remembered it?{' '}
        <Link href={AUTH_LOGIN_PATH} className="text-zinc-900 underline dark:text-zinc-100">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
};
