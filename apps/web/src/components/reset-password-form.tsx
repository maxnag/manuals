'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { AUTH_PASSWORD_MAX_LENGTH, AUTH_PASSWORD_MIN_LENGTH } from '@manuals/shared';

import { AUTH_FORGOT_PASSWORD_PATH } from '../constants';
import { useResetPasswordForm } from '../hooks/use-reset-password-form';
import { AuthCard } from './auth-card';
import { FormAlert } from './form-alert';
import { FormField } from './form-field';

/**
 * Link to ask for a fresh reset email
 *
 * @returns {ReactNode}
 */
const NewLink = (): ReactNode => (
  <Link href={AUTH_FORGOT_PASSWORD_PATH} className="text-zinc-900 underline dark:text-zinc-100">
    Request a new link
  </Link>
);

/**
 * New password form of a reset link, with the password asked twice against typos. A link without a token gets a way
 * to request a new one instead of a form that cannot succeed
 *
 * @returns {ReactNode}
 */
export const ResetPasswordForm = (): ReactNode => {
  const { busy, formError, field, submit, token } = useResetPasswordForm();

  if (token === undefined) {
    return null;
  }

  if (token === null) {
    return (
      <AuthCard title="This link is incomplete">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Open the link from the email as it is, or <NewLink />.
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password">
      <form noValidate onSubmit={event => void submit(event)}>
        <fieldset disabled={busy} className="space-y-3">
          <FormField
            label="New password"
            type="password"
            autoComplete="new-password"
            maxLength={AUTH_PASSWORD_MAX_LENGTH}
            hint={`At least ${AUTH_PASSWORD_MIN_LENGTH} characters`}
            {...field('password')}
          />
          <FormField
            label="Repeat password"
            type="password"
            autoComplete="new-password"
            maxLength={AUTH_PASSWORD_MAX_LENGTH}
            {...field('passwordRepeat')}
          />
          {formError && <FormAlert>{formError}</FormAlert>}
          <button
            type="submit"
            className="w-full rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
            {busy ? 'Please wait…' : 'Set the password'}
          </button>
        </fieldset>
      </form>
      <p className="mt-4 text-center text-sm text-zinc-500">
        Every device signs out. Link expired? <NewLink />
      </p>
    </AuthCard>
  );
};
