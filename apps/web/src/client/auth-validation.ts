import { AUTH_PASSWORD_MIN_LENGTH } from '@manuals/shared';

import type {
  AuthErrorsType,
  AuthFieldType,
  AuthValuesType,
  ForgotPasswordFieldType,
  ResetPasswordFieldType
} from '../interfaces/auth-form.interface';
import type { FormErrorsType, FormValuesType } from '../interfaces/validated-form.interface';

/**
 * Whitespace anywhere makes an email invalid
 */
const WHITESPACE = /\s/;

/**
 * A name must have at least one visible character; any script, hyphens and apostrophes are fine
 */
const VISIBLE_CHARACTER = /\S/;

/**
 * Whether a text looks like local@domain.tld: catches typos; whether the mailbox exists only a confirmation email could
 * tell. Checked without one big regular expression, which would backtrack on long input
 *
 * @param {string} email
 *
 * @returns {boolean}
 */
const looksLikeEmail = (email: string): boolean => {
  const [local, domain, ...rest] = email.split('@');

  return (
    rest.length === 0 &&
    !!local &&
    !!domain &&
    !WHITESPACE.test(email) &&
    domain.includes('.') &&
    !domain.startsWith('.') &&
    !domain.endsWith('.')
  );
};

/**
 * Why the email is invalid; undefined when it is fine
 *
 * @param {string} email
 *
 * @returns {string | undefined}
 */
const validateEmail = (email: string): string | undefined => {
  if (!email.trim()) {
    return 'Enter your email';
  }

  return looksLikeEmail(email.trim()) ? undefined : 'Enter a valid email, e.g. jane@example.com';
};

/**
 * Why the password is invalid; the length rule only applies to a new password
 *
 * @param {string} password
 * @param {boolean} isRegister
 *
 * @returns {string | undefined}
 */
const validatePassword = (password: string, isRegister: boolean): string | undefined => {
  if (!password) {
    return isRegister ? 'Choose a password' : 'Enter your password';
  }

  return isRegister && password.length < AUTH_PASSWORD_MIN_LENGTH ? `At least ${AUTH_PASSWORD_MIN_LENGTH} characters` : undefined;
};

/**
 * Why the repeated password is invalid
 *
 * @param {string} password
 * @param {string} passwordRepeat
 *
 * @returns {string | undefined}
 */
const validatePasswordRepeat = (password: string, passwordRepeat: string): string | undefined => {
  if (!passwordRepeat) {
    return 'Repeat the password';
  }

  return passwordRepeat === password ? undefined : 'Passwords do not match';
};

/**
 * Every invalid field of the sign-in or registration form with its message, in the order of the fields; mirrors the
 * API validation, which stays the authority
 *
 * @param {AuthValuesType} values
 * @param {boolean} isRegister
 *
 * @returns {AuthErrorsType}
 */
export const validateAuthForm = (values: AuthValuesType, isRegister: boolean): AuthErrorsType => {
  const errors: Record<AuthFieldType, string | undefined> = {
    firstName: isRegister && !VISIBLE_CHARACTER.test(values.firstName) ? 'Enter your first name' : undefined,
    lastName: isRegister && !VISIBLE_CHARACTER.test(values.lastName) ? 'Enter your last name' : undefined,
    email: validateEmail(values.email),
    password: validatePassword(values.password, isRegister),
    passwordRepeat: isRegister ? validatePasswordRepeat(values.password, values.passwordRepeat) : undefined
  };

  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message !== undefined));
};

/**
 * Drops the fields without a message
 *
 * @template F
 *
 * @param {Record<F, string | undefined>} errors
 *
 * @returns {FormErrorsType<F>}
 */
const keepErrors = <F extends string>(errors: Record<F, string | undefined>): FormErrorsType<F> =>
  Object.fromEntries(Object.entries(errors).filter(([, message]) => message !== undefined)) as FormErrorsType<F>;

/**
 * Invalid fields of the "email me a reset link" form
 *
 * @param {FormValuesType<ForgotPasswordFieldType>} values
 *
 * @returns {FormErrorsType<ForgotPasswordFieldType>}
 */
export const validateForgotPasswordForm = (values: FormValuesType<ForgotPasswordFieldType>): FormErrorsType<ForgotPasswordFieldType> =>
  keepErrors({ email: validateEmail(values.email) });

/**
 * Invalid fields of the new password form, with the rules of a new account's password
 *
 * @param {FormValuesType<ResetPasswordFieldType>} values
 *
 * @returns {FormErrorsType<ResetPasswordFieldType>}
 */
export const validateResetPasswordForm = (values: FormValuesType<ResetPasswordFieldType>): FormErrorsType<ResetPasswordFieldType> =>
  keepErrors({
    password: validatePassword(values.password, true),
    passwordRepeat: validatePasswordRepeat(values.password, values.passwordRepeat)
  });
