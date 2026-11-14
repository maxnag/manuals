import type { ForgotPasswordFieldType, ResetPasswordFieldType } from './auth-form.interface';
import type { IValidatedFormState } from './validated-form.interface';

/**
 * State of the "email me a reset link" form
 */
export interface IForgotPasswordFormState extends IValidatedFormState<ForgotPasswordFieldType> {
  /**
   * Address the request went to; null until it is sent
   *
   * @var {string | null}
   */
  readonly sentTo: string | null;

  /**
   * Shows the form again, for another address or another email
   *
   * @var {() => void}
   */
  readonly sendAgain: () => void;
}

/**
 * State of the new password form
 */
export interface IResetPasswordFormState extends IValidatedFormState<ResetPasswordFieldType> {
  /**
   * Token of the link: undefined until the page has read it, null when the link has none
   *
   * @var {string | null | undefined}
   */
  readonly token: string | null | undefined;
}
