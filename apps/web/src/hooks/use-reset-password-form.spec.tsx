import { act, renderHook } from '@testing-library/react';
import type { ReactNode, SubmitEvent } from 'react';
import { renderToString } from 'react-dom/server';

import { resetPassword } from '../client/auth-api';
import { navigate } from '../client/navigate';
import { useResetPasswordForm } from './use-reset-password-form';

jest.mock('../client/auth-api');
jest.mock('../client/navigate');

/**
 * Submit event of the form
 */
const submitEvent = (): SubmitEvent<HTMLFormElement> =>
  ({ preventDefault: () => undefined, currentTarget: document.createElement('form') }) as unknown as SubmitEvent<HTMLFormElement>;

describe('useResetPasswordForm (unit)', () => {
  beforeEach(() => {
    window.location.hash = '';
    jest.mocked(resetPassword).mockReset();
    jest.mocked(navigate).mockReset();
  });

  it('reads the token from the fragment of the link', () => {
    window.location.hash = '#token=abc123';

    expect(renderHook(() => useResetPasswordForm()).result.current.token).toBe('abc123');
  });

  it('has no token for a link without one', () => {
    window.location.hash = '#other=1';

    expect(renderHook(() => useResetPasswordForm()).result.current.token).toBeNull();
  });

  it('follows a change of the fragment', () => {
    const { result } = renderHook(() => useResetPasswordForm());

    act(() => {
      window.location.hash = '#token=later';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(result.current.token).toBe('later');
  });

  it('does not know the token on the server, where there is no fragment', () => {
    /**
     * Prints whether the token is known yet
     */
    const Probe = (): ReactNode => (useResetPasswordForm().token === undefined ? 'unknown' : 'known');

    expect(renderToString(<Probe />)).toBe('unknown');
  });

  it.each([
    ['the token of the link', '#token=abc123', 'abc123'],
    ['an empty token without one, for the API to refuse', '', '']
  ])('sends %s with the new password, then loads the home page', async (_case, hash, token) => {
    window.location.hash = hash;
    jest.mocked(resetPassword).mockResolvedValue({ id: 'user-1' } as Awaited<ReturnType<typeof resetPassword>>);
    const { result } = renderHook(() => useResetPasswordForm());

    act(() => {
      result.current.field('password').onChange('a long new password');
      result.current.field('passwordRepeat').onChange('a long new password');
    });
    await act(async () => result.current.submit(submitEvent()));

    expect(resetPassword).toHaveBeenCalledWith({ token, password: 'a long new password' });
    expect(navigate).toHaveBeenCalledWith('/');
  });
});
