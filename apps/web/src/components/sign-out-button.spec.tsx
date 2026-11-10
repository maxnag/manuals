import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { navigate } from '../client/navigate';
import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import { SignOutButton } from './sign-out-button';

jest.mock('../client/request');
jest.mock('../client/navigate');

describe('SignOutButton (unit)', () => {
  beforeEach(() => {
    jest.mocked(request).mockReset();
    jest.mocked(navigate).mockReset();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('signs out through the BFF and loads the sign-in page', async () => {
    jest.mocked(request).mockResolvedValue(undefined);
    render(<SignOutButton />);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));

    expect(request).toHaveBeenCalledWith('auth/logout', { method: 'POST' });
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('still loads the sign-in page when sign-out fails', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(502, 'The API is unavailable'));
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);

    render(<SignOutButton />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sign out' }));

    expect(warnSpy).toHaveBeenCalledWith('Sign-out failed: The API is unavailable');
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});
