import type { SubmitEvent } from 'react';

import type { IFormFieldBinding } from './form-field.interface';

/**
 * Text of every field of a form
 *
 * @template F
 */
export type FormValuesType<F extends string> = Readonly<Record<F, string>>;

/**
 * Message per invalid field of a form, in the order of the fields
 *
 * @template F
 */
export type FormErrorsType<F extends string> = Partial<Record<F, string>>;

/**
 * State and handlers of a form whose fields are checked in the browser before it is sent
 *
 * @template F
 */
export interface IValidatedFormState<F extends string> {
  /**
   * Text of every field
   *
   * @var {FormValuesType<F>}
   */
  readonly values: FormValuesType<F>;

  /**
   * Whether the form is being sent; the fields are locked meanwhile
   *
   * @var {boolean}
   */
  readonly busy: boolean;

  /**
   * Refusal that belongs to no single field, e.g. an expired link
   *
   * @var {string | null}
   */
  readonly formError: string | null;

  /**
   * Value, error and handlers of one field
   *
   * @var {(name: F) => IFormFieldBinding}
   */
  readonly field: (name: F) => IFormFieldBinding;

  /**
   * Validates the form, then sends it
   *
   * @var {(event: SubmitEvent<HTMLFormElement>) => Promise<void>}
   */
  readonly submit: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;

  /**
   * Unlocks the fields after a successful send, for a form that is shown again instead of leaving the page
   *
   * @var {() => void}
   */
  readonly unlock: () => void;
}
