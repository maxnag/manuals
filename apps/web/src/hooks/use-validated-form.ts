import { type SubmitEvent, useState } from 'react';

import type { IFormFieldBinding } from '../interfaces/form-field.interface';
import type { FormErrorsType, FormValuesType, IValidatedFormState } from '../interfaces/validated-form.interface';

/**
 * State of a form checked in the browser: a field shows its error once it has been left or the form submitted, and the
 * error goes away as soon as the value is fixed. A submit with errors focuses the first invalid field; a failed send
 * shows its message for the whole form and unlocks it. A successful one keeps it locked: it leaves the page or
 * replaces the form, and a form shown again unlocks it itself
 *
 * @template F
 *
 * @param {FormValuesType<F>} emptyValues
 * @param {(values: FormValuesType<F>) => FormErrorsType<F>} validate
 * @param {(values: FormValuesType<F>) => Promise<void>} send
 *
 * @returns {IValidatedFormState<F>}
 */
export const useValidatedForm = <F extends string>(
  emptyValues: FormValuesType<F>,
  validate: (values: FormValuesType<F>) => FormErrorsType<F>,
  send: (values: FormValuesType<F>) => Promise<void>
): IValidatedFormState<F> => {
  const [values, setValues] = useState<FormValuesType<F>>(emptyValues);
  const [touched, setTouched] = useState<ReadonlySet<F>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errors = validate(values);

  const field = (name: F): IFormFieldBinding => ({
    name,
    value: values[name],
    error: submitted || touched.has(name) ? errors[name] : undefined,
    onChange: value => setValues(current => ({ ...current, [name]: value })),
    onBlur: () => setTouched(current => new Set(current).add(name))
  });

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
      await send(values);
    } catch (failure) {
      setFormError(failure instanceof Error ? failure.message : 'Something went wrong');
      setBusy(false);
    }
  };

  return { values, busy, formError, field, submit, unlock: () => setBusy(false) };
};
