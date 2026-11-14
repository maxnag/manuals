import { useState } from 'react';

import { requestPasswordReset } from '../client/auth-api';
import { validateForgotPasswordForm } from '../client/auth-validation';
import type { ForgotPasswordFieldType } from '../interfaces/auth-form.interface';
import type { IForgotPasswordFormState } from '../interfaces/password-reset-form.interface';
import type { FormValuesType } from '../interfaces/validated-form.interface';
import { useValidatedForm } from './use-validated-form';

/**
 * Text of the field of a fresh form
 */
const EMPTY_VALUES: FormValuesType<ForgotPasswordFieldType> = { email: '' };

/**
 * State of the "email me a reset link" form; after sending it remembers the address to say where the link went, and
 * "send it again" brings the form back unlocked, with the address kept
 *
 * @returns {IForgotPasswordFormState}
 */
export const useForgotPasswordForm = (): IForgotPasswordFormState => {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useValidatedForm(EMPTY_VALUES, validateForgotPasswordForm, async ({ email }) => {
    await requestPasswordReset({ email: email.trim() });
    setSentTo(email.trim());
  });

  return {
    ...form,
    sentTo,
    sendAgain: () => {
      form.unlock();
      setSentTo(null);
    }
  };
};
