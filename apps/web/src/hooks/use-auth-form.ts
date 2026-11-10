import { type SubmitEvent, useState } from 'react';

import type { IUser } from '@manuals/shared';

import { login, register } from '../client/auth-api';
import { validateAuthForm } from '../client/auth-validation';
import { navigate } from '../client/navigate';
import { RequestError } from '../client/request-error';
import { AUTH_HOME_PATH } from '../constants';
import type { AuthErrorsType, AuthFieldType, AuthModeType, AuthValuesType, IAuthFormState } from '../interfaces/auth-form.interface';
import type { IFormFieldBinding } from '../interfaces/form-field.interface';

/**
 * HTTP status of "the email already has an account"; that answer belongs under the email field
 */
const EMAIL_TAKEN_STATUS = 409;

/**
 * Text of every field of a fresh form
 */
const EMPTY_VALUES: AuthValuesType = { firstName: '', lastName: '', email: '', password: '', passwordRepeat: '' };

/**
 * State of the sign-in and registration form: a field shows its error once it has been left or the form submitted,
 * and the error goes away as soon as the value is fixed. The repeated password is compared here and never sent.
 * On success the page is loaded anew, so the header and every server component see the new session
 *
 * @param {AuthModeType} mode
 *
 * @returns {IAuthFormState}
 */
export const useAuthForm = (mode: AuthModeType): IAuthFormState => {
  const isRegister = mode === 'register';
  const [values, setValues] = useState<AuthValuesType>(EMPTY_VALUES);
  const [touched, setTouched] = useState<ReadonlySet<AuthFieldType>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<AuthErrorsType>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errors = validateAuthForm(values, isRegister);

  const field = (name: AuthFieldType): IFormFieldBinding => ({
    name,
    value: values[name],
    error: (submitted || touched.has(name) ? errors[name] : undefined) ?? serverErrors[name],
    onChange: value => {
      setValues(current => ({ ...current, [name]: value }));
      setServerErrors(current => ({ ...current, [name]: undefined }));
    },
    onBlur: () => setTouched(current => new Set(current).add(name))
  });

  const send = async (): Promise<IUser> => {
    const email = values.email.trim();

    return isRegister
      ? register({ email, password: values.password, first_name: values.firstName, last_name: values.lastName })
      : login({ email, password: values.password });
  };

  const submit = async (event: SubmitEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    setSubmitted(true);
    setFormError(null);

    const [firstInvalid] = Object.keys(errors);

    if (firstInvalid) {
      (event.currentTarget.elements.namedItem(firstInvalid) as HTMLInputElement | null)?.focus();

      return;
    }

    setBusy(true);

    try {
      await send();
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

  return { isRegister, busy, formError, field, submit };
};
