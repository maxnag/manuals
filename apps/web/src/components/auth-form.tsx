'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

import { AUTH_EMAIL_MAX_LENGTH, AUTH_NAME_MAX_LENGTH, AUTH_PASSWORD_MAX_LENGTH, AUTH_PASSWORD_MIN_LENGTH } from '@manuals/shared';

import { AUTH_FORGOT_PASSWORD_PATH, AUTH_LOGIN_PATH, AUTH_REGISTER_PATH } from '../constants';
import { useAuthForm } from '../hooks/use-auth-form';
import type { AuthModeType } from '../interfaces/auth-form.interface';
import { FormField } from './form-field';

/**
 * Props of the auth form
 */
interface IAuthFormProps {
  /**
   * Sign in to an existing account, or create one (asks for the name too)
   *
   * @var {AuthModeType}
   */
  readonly mode: AuthModeType;
}

/**
 * Sign-in and registration form with its own validation instead of the browser's bubbles; registration asks for the
 * password twice against typos, sign-in links to the password reset. State, validation and sending live in useAuthForm
 *
 * @param {IAuthFormProps} props
 *
 * @returns {ReactNode}
 */
export const AuthForm = ({ mode }: IAuthFormProps): ReactNode => {
  const { isRegister, busy, formError, field, submit } = useAuthForm(mode);
  const submitLabel = isRegister ? 'Create account' : 'Sign in';

  return (
    <form
      noValidate
      onSubmit={event => void submit(event)}
      className="mx-auto max-w-sm rounded-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
      <h1 className="mb-4 text-lg font-semibold">{isRegister ? 'Create an account' : 'Sign in'}</h1>
      <fieldset disabled={busy} className="space-y-3">
        {isRegister && (
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="First name" autoComplete="given-name" maxLength={AUTH_NAME_MAX_LENGTH} {...field('firstName')} />
            <FormField label="Last name" autoComplete="family-name" maxLength={AUTH_NAME_MAX_LENGTH} {...field('lastName')} />
          </div>
        )}
        <FormField label="Email" type="email" autoComplete="email" maxLength={AUTH_EMAIL_MAX_LENGTH} {...field('email')} />
        <FormField
          label="Password"
          type="password"
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          maxLength={AUTH_PASSWORD_MAX_LENGTH}
          hint={isRegister ? `At least ${AUTH_PASSWORD_MIN_LENGTH} characters` : undefined}
          {...field('password')}
        />
        {!isRegister && (
          <p className="-mt-1 text-right text-xs">
            <Link href={AUTH_FORGOT_PASSWORD_PATH} className="text-zinc-500 underline hover:text-zinc-900 dark:hover:text-zinc-100">
              Forgot password?
            </Link>
          </p>
        )}
        {isRegister && (
          <FormField
            label="Repeat password"
            type="password"
            autoComplete="new-password"
            maxLength={AUTH_PASSWORD_MAX_LENGTH}
            {...field('passwordRepeat')}
          />
        )}
        {formError && (
          <p
            role="alert"
            className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {formError}
          </p>
        )}
        <button
          type="submit"
          className="w-full rounded bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          {busy ? 'Please wait…' : submitLabel}
        </button>
      </fieldset>
      <p className="mt-4 text-center text-sm text-zinc-500">
        {isRegister ? 'Already have an account? ' : 'No account yet? '}
        <Link href={isRegister ? AUTH_LOGIN_PATH : AUTH_REGISTER_PATH} className="text-zinc-900 underline dark:text-zinc-100">
          {isRegister ? 'Sign in' : 'Create one'}
        </Link>
      </p>
    </form>
  );
};
