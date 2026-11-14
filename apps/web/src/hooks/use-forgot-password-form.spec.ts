import { act, renderHook } from '@testing-library/react';
import type { SubmitEvent } from 'react';

import { request } from '../client/request';
import { useForgotPasswordForm } from './use-forgot-password-form';

jest.mock('../client/request');

/**
 * Submit event of a valid form
 *
 * @returns {SubmitEvent<HTMLFormElement>}
 */
const submitEvent = (): SubmitEvent<HTMLFormElement> =>
  ({ preventDefault: jest.fn(), currentTarget: { elements: { namedItem: () => null } } }) as unknown as SubmitEvent<HTMLFormElement>;

describe('useForgotPasswordForm (unit)', () => {
  beforeEach(() => {
    jest.mocked(request).mockReset().mockResolvedValue(undefined);
  });

  it('trims the email itself: the email input of a browser does, but the hook does not rely on it', async () => {
    const { result } = renderHook(() => useForgotPasswordForm());

    act(() => result.current.field('email').onChange('  jane@example.com '));
    await act(() => result.current.submit(submitEvent()));

    expect(request).toHaveBeenCalledWith('auth/forgot-password', expect.objectContaining({ body: '{"email":"jane@example.com"}' }));
    expect(result.current.sentTo).toBe('jane@example.com');
  });

  it('sendAgain() forgets where the link went and unlocks the form', async () => {
    const { result } = renderHook(() => useForgotPasswordForm());

    act(() => result.current.field('email').onChange('jane@example.com'));
    await act(() => result.current.submit(submitEvent()));
    act(() => result.current.sendAgain());

    expect(result.current.sentTo).toBeNull();
    expect(result.current.busy).toBe(false);
  });
});
