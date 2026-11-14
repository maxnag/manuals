import { useSyncExternalStore } from 'react';

import { resetPassword } from '../client/auth-api';
import { validateResetPasswordForm } from '../client/auth-validation';
import { navigate } from '../client/navigate';
import { AUTH_HOME_PATH, RESET_TOKEN_FRAGMENT_KEY } from '../constants';
import type { ResetPasswordFieldType } from '../interfaces/auth-form.interface';
import type { IResetPasswordFormState } from '../interfaces/password-reset-form.interface';
import type { FormValuesType } from '../interfaces/validated-form.interface';
import { useValidatedForm } from './use-validated-form';

/**
 * Text of every field of a fresh form
 */
const EMPTY_VALUES: FormValuesType<ResetPasswordFieldType> = { password: '', passwordRepeat: '' };

/**
 * Re-reads the token when the fragment changes
 *
 * @param {() => void} onChange
 *
 * @returns {() => void} unsubscribes
 */
const subscribeToHash = (onChange: () => void): (() => void) => {
  window.addEventListener('hashchange', onChange);

  return () => window.removeEventListener('hashchange', onChange);
};

/**
 * Token in the fragment of the address; null when the link has none, or an empty one
 *
 * @returns {string | null}
 */
const readToken = (): string | null => new URLSearchParams(window.location.hash.slice(1)).get(RESET_TOKEN_FRAGMENT_KEY) || null;

/**
 * The server never sees a fragment, so its render knows no token yet
 *
 * @returns {undefined}
 */
const readServerToken = (): undefined => undefined;

/**
 * State of the new password form. The token comes from the fragment of the link, read once the page is in the browser;
 * on success the page is loaded anew with the new session
 *
 * @returns {IResetPasswordFormState}
 */
export const useResetPasswordForm = (): IResetPasswordFormState => {
  const token = useSyncExternalStore<string | null | undefined>(subscribeToHash, readToken, readServerToken);
  const form = useValidatedForm(EMPTY_VALUES, validateResetPasswordForm, async ({ password }) => {
    await resetPassword({ token: token ?? '', password });
    navigate(AUTH_HOME_PATH);
  });

  return { ...form, token };
};
