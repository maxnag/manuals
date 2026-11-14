import type { SubmitEvent } from 'react';

import type { IFormFieldBinding } from './form-field.interface';

/**
 * Sign in to an existing account, or create one (asks for the name too)
 */
export type AuthModeType = 'login' | 'register';

/**
 * Fields of the form, in the order they are shown: the first invalid one gets the focus
 */
export type AuthFieldType = 'firstName' | 'lastName' | 'email' | 'password' | 'passwordRepeat';

/**
 * Field of the "email me a reset link" form
 */
export type ForgotPasswordFieldType = 'email';

/**
 * Fields of the new password form, in the order they are shown
 */
export type ResetPasswordFieldType = 'password' | 'passwordRepeat';

/**
 * Text of every field
 */
export type AuthValuesType = Readonly<Record<AuthFieldType, string>>;

/**
 * Message per invalid field
 */
export type AuthErrorsType = Partial<Record<AuthFieldType, string>>;

/**
 * State and handlers of the sign-in and registration form
 */
export interface IAuthFormState {
  /**
   * Whether the form creates an account
   *
   * @var {boolean}
   */
  readonly isRegister: boolean;

  /**
   * Whether the form is being sent; the fields are locked meanwhile
   *
   * @var {boolean}
   */
  readonly busy: boolean;

  /**
   * Refusal that belongs to no single field, e.g. wrong credentials
   *
   * @var {string | null}
   */
  readonly formError: string | null;

  /**
   * Value, error and handlers of one field
   *
   * @var {(name: AuthFieldType) => IFormFieldBinding}
   */
  readonly field: (name: AuthFieldType) => IFormFieldBinding;

  /**
   * Validates the form, then signs in or registers
   *
   * @var {(event: SubmitEvent<HTMLFormElement>) => Promise<void>}
   */
  readonly submit: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
}
