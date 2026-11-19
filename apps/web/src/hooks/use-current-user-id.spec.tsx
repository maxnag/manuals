import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

import { CurrentUserProvider } from '../components/current-user-provider';
import { useCurrentUserId } from './use-current-user-id';

describe('useCurrentUserId (unit)', () => {
  it('is the id the layout gives', () => {
    const { result } = renderHook(() => useCurrentUserId(), {
      wrapper: ({ children }: { children: ReactNode }) => <CurrentUserProvider userId="user-a">{children}</CurrentUserProvider>
    });

    expect(result.current).toBe('user-a');
  });

  it('is empty without a session', () => {
    expect(renderHook(() => useCurrentUserId()).result.current).toBe('');
  });
});
