'use client';

import Link from 'next/link';
import { type ReactNode, type SubmitEvent, useState } from 'react';

import {
  AUTH_EMAIL_MAX_LENGTH,
  AUTH_NAME_MAX_LENGTH,
  AUTH_PASSWORD_MAX_LENGTH,
  AUTH_PASSWORD_MIN_LENGTH,
  type ILoginRequest,
  type IRegisterRequest,
  type IUser
} from '@manuals/shared';

import { navigate } from '../client/navigate';
import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import { AUTH_HOME_PATH, AUTH_LOGIN_PATH, AUTH_REGISTER_PATH } from '../constants';

/**
 * Fields of the form, in the order they are shown: the first invalid one gets the focus
 */
type AuthFieldType = 'firstName' | 'lastName' | 'email' | 'password' | 'passwordRepeat';

/**
 * Message per invalid field
 */
type AuthErrorsType = Partial<Record<AuthFieldType, string>>;

/**
 * Props of the auth form
 */
interface IAuthFormProps {
  /**
   * Sign in to an existing account, or create one (asks for the name too)
   *
   * @var {'login' | 'register'}
   */
  readonly mode: 'login' | 'register';
}

/**
 * Props of one labelled text field
 */
interface IFieldProps {
  readonly name: AuthFieldType;
  readonly label: string;
  readonly value: string;
  readonly type?: 'text' | 'email' | 'password';
  readonly autoComplete: string;
  readonly maxLength: number;
  readonly error: string | undefined;
  readonly hint?: string;
  readonly onChange: (value: string) => void;
  readonly onBlur: () => void;
}

/**
 * Whitespace anywhere makes an email invalid
 */
const WHITESPACE = /\s/;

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
 * A name must have at least one visible character; any script, hyphens and apostrophes are fine
 */
const VISIBLE_CHARACTER = /\S/;

/**
 * HTTP status of "the email already has an account"; that answer belongs under the email field
 */
const EMAIL_TAKEN_STATUS = 409;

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
 * Every invalid field of the form with its message; mirrors the API validation, which stays the authority
 *
 * @param {Record<AuthFieldType, string>} values
 * @param {boolean} isRegister
 *
 * @returns {AuthErrorsType}
 */
const validate = (values: Readonly<Record<AuthFieldType, string>>, isRegister: boolean): AuthErrorsType => {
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
 * Labelled text field with its error, or a hint while it is valid
 *
 * @param {IFieldProps} props
 *
 * @returns {ReactNode}
 */
const Field = ({ name, label, value, type = 'text', autoComplete, maxLength, error, hint, onChange, onBlur }: IFieldProps): ReactNode => {
  const message = error ?? hint;
  const id = `auth-${name}`;

  return (
    <div className="text-sm">
      <label htmlFor={id} className="mb-1 block text-zinc-600 dark:text-zinc-400">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        maxLength={maxLength}
        value={value}
        onChange={event => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={error !== undefined}
        aria-describedby={message ? `${id}-message` : undefined}
        className={`w-full rounded border bg-transparent px-2 py-1.5 outline-none transition-colors disabled:opacity-50 ${
          error
            ? 'border-red-500 focus:ring-2 focus:ring-red-500/30 dark:border-red-400'
            : 'border-zinc-300 focus:border-zinc-500 focus:ring-2 focus:ring-zinc-500/20 dark:border-zinc-700'
        }`}
      />
      {message && (
        <span id={`${id}-message`} className={`mt-1 block text-xs ${error ? 'text-red-600 dark:text-red-400' : 'text-zinc-500'}`}>
          {message}
        </span>
      )}
    </div>
  );
};

/**
 * Sign-in and registration form with its own validation instead of the browser's bubbles: a field shows its error
 * once it has been left or the form submitted, and the error goes away as soon as the value is fixed. Registration
 * asks for the password twice against typos; the repeat is compared here and never sent, the API gets one password.
 * The BFF keeps the token in an httpOnly cookie; on success the page is loaded anew, so the header and every server
 * component see the new session
 *
 * @param {IAuthFormProps} props
 *
 * @returns {ReactNode}
 */
export const AuthForm = ({ mode }: IAuthFormProps): ReactNode => {
  const isRegister = mode === 'register';
  const submitLabel = isRegister ? 'Create account' : 'Sign in';
  const [values, setValues] = useState<Record<AuthFieldType, string>>({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    passwordRepeat: ''
  });
  const [touched, setTouched] = useState<ReadonlySet<AuthFieldType>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<AuthErrorsType>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errors = validate(values, isRegister);

  const errorOf = (field: AuthFieldType): string | undefined =>
    (submitted || touched.has(field) ? errors[field] : undefined) ?? serverErrors[field];

  const fieldProps = (field: AuthFieldType): Pick<IFieldProps, 'name' | 'value' | 'error' | 'onChange' | 'onBlur'> => ({
    name: field,
    value: values[field],
    error: errorOf(field),
    onChange: value => {
      setValues(current => ({ ...current, [field]: value }));
      setServerErrors(current => ({ ...current, [field]: undefined }));
    },
    onBlur: () => setTouched(current => new Set(current).add(field))
  });

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setSubmitted(true);
    setFormError(null);

    const [firstInvalid] = Object.keys(errors);

    if (firstInvalid) {
      (event.currentTarget.elements.namedItem(firstInvalid) as HTMLInputElement | null)?.focus();

      return;
    }

    const body: ILoginRequest | IRegisterRequest = isRegister
      ? { email: values.email.trim(), password: values.password, first_name: values.firstName, last_name: values.lastName }
      : { email: values.email.trim(), password: values.password };

    setBusy(true);

    try {
      await request<IUser>(`auth/${mode}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      navigate(AUTH_HOME_PATH);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Something went wrong';

      if (failure instanceof RequestError && failure.status === EMAIL_TAKEN_STATUS) {
        setServerErrors({ email: message });
      } else {
        setFormError(message);
      }

      setBusy(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={event => void onSubmit(event)}
      className="mx-auto max-w-sm rounded-lg border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
      <h1 className="mb-4 text-lg font-semibold">{isRegister ? 'Create an account' : 'Sign in'}</h1>
      <fieldset disabled={busy} className="space-y-3">
        {isRegister && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="First name" autoComplete="given-name" maxLength={AUTH_NAME_MAX_LENGTH} {...fieldProps('firstName')} />
            <Field label="Last name" autoComplete="family-name" maxLength={AUTH_NAME_MAX_LENGTH} {...fieldProps('lastName')} />
          </div>
        )}
        <Field label="Email" type="email" autoComplete="email" maxLength={AUTH_EMAIL_MAX_LENGTH} {...fieldProps('email')} />
        <Field
          label="Password"
          type="password"
          autoComplete={isRegister ? 'new-password' : 'current-password'}
          maxLength={AUTH_PASSWORD_MAX_LENGTH}
          hint={isRegister ? `At least ${AUTH_PASSWORD_MIN_LENGTH} characters` : undefined}
          {...fieldProps('password')}
        />
        {isRegister && (
          <Field
            label="Repeat password"
            type="password"
            autoComplete="new-password"
            maxLength={AUTH_PASSWORD_MAX_LENGTH}
            {...fieldProps('passwordRepeat')}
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
