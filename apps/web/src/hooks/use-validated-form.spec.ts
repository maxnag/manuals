import { act, renderHook } from '@testing-library/react';
import type { SubmitEvent } from 'react';

import type { FormErrorsType, FormValuesType } from '../interfaces/validated-form.interface';
import { useValidatedForm } from './use-validated-form';

type FieldType = 'name';

const EMPTY: FormValuesType<FieldType> = { name: '' };

/**
 * Needs a name
 *
 * @param {FormValuesType<FieldType>} values
 *
 * @returns {FormErrorsType<FieldType>}
 */
const validate = (values: FormValuesType<FieldType>): FormErrorsType<FieldType> => (values.name ? {} : { name: 'Enter a name' });

/**
 * Submit event of the form; namedItem() gives the field to focus
 *
 * @param {jest.Mock} focus
 *
 * @returns {SubmitEvent<HTMLFormElement>}
 */
const submitEvent = (focus: jest.Mock = jest.fn()): SubmitEvent<HTMLFormElement> =>
  ({ preventDefault: jest.fn(), currentTarget: { elements: { namedItem: () => ({ focus }) } } }) as unknown as SubmitEvent<HTMLFormElement>;

describe('useValidatedForm (unit)', () => {
  it('hides an error until the field is left, and drops it as soon as the value is fixed', () => {
    const { result } = renderHook(() => useValidatedForm(EMPTY, validate, jest.fn()));

    expect(result.current.field('name').error).toBeUndefined();

    act(() => result.current.field('name').onBlur());
    expect(result.current.field('name').error).toBe('Enter a name');

    act(() => result.current.field('name').onChange('Jane'));
    expect(result.current.field('name')).toEqual(expect.objectContaining({ value: 'Jane', error: undefined }));
  });

  it('a submit with errors shows them, focuses the first invalid field and sends nothing', async () => {
    const send = jest.fn();
    const focus = jest.fn();
    const { result } = renderHook(() => useValidatedForm(EMPTY, validate, send));

    await act(() => result.current.submit(submitEvent(focus)));

    expect(result.current.field('name').error).toBe('Enter a name');
    expect(focus).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
  });

  it('sends the values and stays locked after a success: the page moves on', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useValidatedForm(EMPTY, validate, send));

    act(() => result.current.field('name').onChange('Jane'));
    await act(() => result.current.submit(submitEvent()));

    expect(send).toHaveBeenCalledWith({ name: 'Jane' });
    expect(result.current.busy).toBe(true);
    expect(result.current.formError).toBeNull();
  });

  it('unlock() frees the fields after a success, for a form shown again', async () => {
    const { result } = renderHook(() => useValidatedForm(EMPTY, validate, jest.fn().mockResolvedValue(undefined)));

    act(() => result.current.field('name').onChange('Jane'));
    await act(() => result.current.submit(submitEvent()));
    act(() => result.current.unlock());

    expect(result.current.busy).toBe(false);
    expect(result.current.values).toEqual({ name: 'Jane' });
  });

  it.each([
    ['an error', new Error('The API is unavailable'), 'The API is unavailable'],
    ['anything else', 'boom', 'Something went wrong']
  ])('a failed send of %s shows its message and unlocks the form', async (_name, failure, message) => {
    const send = jest.fn().mockRejectedValue(failure);
    const { result } = renderHook(() => useValidatedForm(EMPTY, validate, send));

    act(() => result.current.field('name').onChange('Jane'));
    await act(() => result.current.submit(submitEvent()));

    expect(result.current.formError).toBe(message);
    expect(result.current.busy).toBe(false);
  });

  it('the next submit clears the message of the last failure', async () => {
    const send = jest
      .fn()
      .mockRejectedValueOnce(new Error('Try again'))
      .mockReturnValue(new Promise(() => undefined));
    const { result } = renderHook(() => useValidatedForm(EMPTY, validate, send));

    act(() => result.current.field('name').onChange('Jane'));
    await act(() => result.current.submit(submitEvent()));
    act(() => void result.current.submit(submitEvent()));

    expect(result.current.formError).toBeNull();
  });
});
