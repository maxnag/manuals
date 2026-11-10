import { type RenderHookResult, act, renderHook } from '@testing-library/react';
import type { SubmitEvent } from 'react';

import { navigate } from '../client/navigate';
import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import type { AuthFieldType, AuthModeType, IAuthFormState } from '../interfaces/auth-form.interface';
import { useAuthForm } from './use-auth-form';

jest.mock('../client/request');
jest.mock('../client/navigate');

/**
 * Submit event of the form; namedItem() gives the field to focus
 *
 * @param {jest.Mock} focus
 *
 * @returns {{ event: SubmitEvent<HTMLFormElement>; namedItem: jest.Mock }}
 */
const submitEvent = (focus: jest.Mock = jest.fn()): { event: SubmitEvent<HTMLFormElement>; namedItem: jest.Mock } => {
  const namedItem = jest.fn(() => ({ focus }));
  const event = { preventDefault: jest.fn(), currentTarget: { elements: { namedItem } } } as unknown as SubmitEvent<HTMLFormElement>;

  return { event, namedItem };
};

/**
 * Renders the hook in the given mode
 *
 * @param {AuthModeType} mode
 *
 * @returns {RenderHookResult<IAuthFormState, unknown>}
 */
const renderForm = (mode: AuthModeType): RenderHookResult<IAuthFormState, unknown> => renderHook(() => useAuthForm(mode));

/**
 * Types the given text into the fields
 *
 * @param {RenderHookResult<IAuthFormState, unknown>} hook
 * @param {Partial<Record<AuthFieldType, string>>} values
 *
 * @returns {void}
 */
const fill = ({ result }: RenderHookResult<IAuthFormState, unknown>, values: Partial<Record<AuthFieldType, string>>): void => {
  for (const [name, value] of Object.entries(values)) {
    act(() => result.current.field(name as AuthFieldType).onChange(value));
  }
};

const VALID_REGISTRATION: Record<AuthFieldType, string> = {
  firstName: 'Jane',
  lastName: 'Doe',
  email: ' jane@example.com ',
  password: 'correct horse',
  passwordRepeat: 'correct horse'
};

describe('useAuthForm (unit)', () => {
  beforeEach(() => {
    jest.mocked(request).mockReset();
    jest.mocked(navigate).mockReset();
  });

  it('knows its mode', () => {
    expect(renderForm('register').result.current.isRegister).toBe(true);
    expect(renderForm('login').result.current.isRegister).toBe(false);
  });

  it('shows no error before the field is left or the form submitted', () => {
    const { result } = renderForm('register');

    expect(result.current.field('email')).toEqual(expect.objectContaining({ name: 'email', value: '', error: undefined }));
  });

  it('shows the error of a field once it is left, and only of that field', () => {
    const hook = renderForm('register');

    act(() => hook.result.current.field('email').onBlur());

    expect(hook.result.current.field('email').error).toBe('Enter your email');
    expect(hook.result.current.field('firstName').error).toBeUndefined();
  });

  it('marks every field on submit, focuses the first invalid one and sends nothing', async () => {
    const hook = renderForm('register');
    const focus = jest.fn();
    const { event, namedItem } = submitEvent(focus);

    await act(async () => hook.result.current.submit(event));

    expect(namedItem).toHaveBeenCalledWith('firstName');
    expect(focus).toHaveBeenCalledTimes(1);
    expect(hook.result.current.field('passwordRepeat').error).toBe('Repeat the password');
    expect(request).not.toHaveBeenCalled();
  });

  it('registers with the trimmed email and one password, then loads the home page', async () => {
    const hook = renderForm('register');

    jest.mocked(request).mockResolvedValue({ id: 'user-1' });
    fill(hook, VALID_REGISTRATION);
    await act(async () => hook.result.current.submit(submitEvent().event));

    expect(request).toHaveBeenCalledWith(
      'auth/register',
      expect.objectContaining({
        body: JSON.stringify({ email: 'jane@example.com', password: 'correct horse', first_name: 'Jane', last_name: 'Doe' })
      })
    );
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('signs in with email and password only', async () => {
    const hook = renderForm('login');

    jest.mocked(request).mockResolvedValue({ id: 'user-1' });
    fill(hook, { email: 'jane@example.com', password: 'x' });
    await act(async () => hook.result.current.submit(submitEvent().event));

    expect(request).toHaveBeenCalledWith('auth/login', expect.objectContaining({ body: '{"email":"jane@example.com","password":"x"}' }));
  });

  it('is busy while the request is on its way', async () => {
    const hook = renderForm('login');
    let finish = (_value: unknown): void => undefined;

    jest.mocked(request).mockReturnValue(new Promise(resolve => (finish = resolve)));
    fill(hook, { email: 'jane@example.com', password: 'x' });

    let submitted: Promise<void> = Promise.resolve();

    act(() => {
      submitted = hook.result.current.submit(submitEvent().event);
    });

    expect(hook.result.current.busy).toBe(true);

    await act(async () => {
      finish({ id: 'user-1' });
      await submitted;
    });
  });

  it('puts a taken email under the email field until the email is changed', async () => {
    const hook = renderForm('register');

    jest.mocked(request).mockRejectedValue(new RequestError(409, 'An account with this email already exists'));
    fill(hook, VALID_REGISTRATION);
    await act(async () => hook.result.current.submit(submitEvent().event));

    expect(hook.result.current.field('email').error).toBe('An account with this email already exists');
    expect(hook.result.current.formError).toBeNull();
    expect(hook.result.current.busy).toBe(false);

    fill(hook, { email: 'jane2@example.com' });

    expect(hook.result.current.field('email').error).toBeUndefined();
  });

  it('shows any other refusal for the whole form and lets the user try again', async () => {
    const hook = renderForm('login');

    jest.mocked(request).mockRejectedValue(new RequestError(401, 'Invalid email or password'));
    fill(hook, { email: 'jane@example.com', password: 'wrong' });
    await act(async () => hook.result.current.submit(submitEvent().event));

    expect(hook.result.current.formError).toBe('Invalid email or password');
    expect(hook.result.current.busy).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('shows a generic message when the failure is not an Error', async () => {
    const hook = renderForm('login');

    jest.mocked(request).mockRejectedValue('network down');
    fill(hook, { email: 'jane@example.com', password: 'x' });
    await act(async () => hook.result.current.submit(submitEvent().event));

    expect(hook.result.current.formError).toBe('Something went wrong');
  });
});
