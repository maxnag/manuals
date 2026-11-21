import { type RenderHookResult, act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { SWRConfig } from 'swr';

import type { ICategory, IChatResponse } from '@manuals/shared';

import { forgetChatHistories, writeChatHistory } from '../client/chat-history';
import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import { CurrentUserProvider } from '../components/current-user-provider';
import type { IChatState } from '../interfaces/chat-state.interface';
import { useChat } from './use-chat';

jest.mock('../client/request');

const CATEGORIES: ICategory[] = [{ category: 'oven', documents: 2, languages: ['en'], selected: false }];

const ANSWER: IChatResponse = {
  answer: 'Clean the filter [oven.pdf, p. 12]',
  answer_language: 'en',
  sources: [],
  used_chunks: [],
  provider: 'ollama'
};

/**
 * Renders the hook for a signed-in user with its own SWR cache, once the categories are loaded
 *
 * @param {string} userId
 *
 * @returns {Promise<RenderHookResult<IChatState, unknown>>}
 */
const renderChat = async (userId = 'user-a'): Promise<RenderHookResult<IChatState, unknown>> => {
  const hook = renderHook(() => useChat(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <CurrentUserProvider userId={userId}>
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
      </CurrentUserProvider>
    )
  });

  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));

  return hook;
};

/**
 * Fake API: the categories, and every question answered by the given handler
 *
 * @param {() => Promise<unknown>} answer
 *
 * @returns {void}
 */
const fakeAPI = (answer: () => Promise<unknown>): void => {
  jest.mocked(request).mockImplementation((path: string) => (path === 'categories' ? Promise.resolve(CATEGORIES) : answer()));
};

describe('useChat (unit)', () => {
  beforeEach(() => {
    forgetChatHistories();
    sessionStorage.clear();
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('reads the categories', async () => {
    fakeAPI(() => Promise.resolve(ANSWER));
    const { result } = await renderChat();

    expect(result.current.categories).toEqual(CATEGORIES);
    expect(result.current.categoriesError).toBeUndefined();
    expect(result.current.exchanges).toEqual([]);
    expect(result.current.asking).toBe(false);
  });

  it('gives the reason the categories could not be read', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(502, 'The API is unavailable'));
    const { result } = await renderChat();

    expect(result.current.categoriesError?.message).toBe('The API is unavailable');
  });

  it('puts the question on top at once, asking until the answer comes', async () => {
    let finish = (_value: unknown): void => undefined;

    fakeAPI(() => new Promise(resolve => (finish = resolve)));
    const { result } = await renderChat();
    let asked: Promise<void> = Promise.resolve();

    act(() => {
      asked = result.current.ask({ question: 'E-5?', categories: ['oven'] });
    });

    expect(result.current.asking).toBe(true);
    expect(result.current.exchanges[0]).toEqual(expect.objectContaining({ question: 'E-5?', categories: ['oven'] }));
    expect(result.current.exchanges[0]?.response).toBeUndefined();

    await act(async () => {
      finish(ANSWER);
      await asked;
    });

    expect(result.current.asking).toBe(false);
    expect(result.current.exchanges[0]?.response).toEqual(ANSWER);
  });

  it('keeps the newest question first and asks across all manuals without a category', async () => {
    fakeAPI(() => Promise.resolve(ANSWER));
    const { result } = await renderChat();

    await act(async () => result.current.ask({ question: 'first' }));
    await act(async () => result.current.ask({ question: 'second' }));

    expect(result.current.exchanges.map(exchange => exchange.question)).toEqual(['second', 'first']);
    expect(result.current.exchanges[1]?.categories).toBeUndefined();
    expect(new Set(result.current.exchanges.map(exchange => exchange.id)).size).toBe(2);
  });

  it('settles a failed question with the reason, so the next one can be asked', async () => {
    fakeAPI(() => Promise.reject(new RequestError(503, 'No chat provider is available')));
    const { result } = await renderChat();

    await act(async () => result.current.ask({ question: 'E-5?' }));

    expect(result.current.exchanges[0]?.error).toBe('No chat provider is available');
    expect(result.current.asking).toBe(false);
  });

  it('gives a generic reason when the failure is not an Error', async () => {
    jest.mocked(request).mockResolvedValueOnce(CATEGORIES).mockRejectedValueOnce('network down');
    const { result } = await renderChat();

    await act(async () => result.current.ask({ question: 'E-5?' }));

    expect(result.current.exchanges[0]?.error).toBe('The question could not be answered');
  });

  it('clears the history', async () => {
    fakeAPI(() => Promise.resolve(ANSWER));
    const { result } = await renderChat();

    await act(async () => result.current.ask({ question: 'E-5?' }));
    act(() => result.current.clear());

    expect(result.current.exchanges).toEqual([]);
  });

  describe('history of the tab', () => {
    it('brings the answered questions back after the chat is left and opened again, as from a cited manual', async () => {
      fakeAPI(() => Promise.resolve(ANSWER));
      const first = await renderChat();

      await act(async () => first.result.current.ask({ question: 'E-5?' }));
      first.unmount();

      const again = await renderChat();

      expect(again.result.current.exchanges).toEqual([expect.objectContaining({ question: 'E-5?', response: ANSWER })]);
    });

    it('keeps the history under the id of the user, so another account in the same tab does not see it', async () => {
      fakeAPI(() => Promise.resolve(ANSWER));
      const userA = await renderChat('user-a');

      await act(async () => userA.result.current.ask({ question: 'E-5?' }));
      userA.unmount();

      expect(sessionStorage.getItem('manuals:chat:v2:user-a')).toContain('E-5?');
      expect((await renderChat('user-b')).result.current.exchanges).toEqual([]);
    });

    it('stores a question only once it is answered', async () => {
      let finish = (_value: unknown): void => undefined;

      fakeAPI(() => new Promise(resolve => (finish = resolve)));
      const { result } = await renderChat();
      let asked: Promise<void> = Promise.resolve();

      act(() => {
        asked = result.current.ask({ question: 'E-5?' });
      });

      expect(sessionStorage.getItem('manuals:chat:v2:user-a')).toBeNull();

      await act(async () => {
        finish(ANSWER);
        await asked;
      });

      expect(sessionStorage.getItem('manuals:chat:v2:user-a')).toContain('E-5?');
    });

    it('stores a failed question with its reason as well', async () => {
      fakeAPI(() => Promise.reject(new RequestError(503, 'No chat provider is available')));
      const { result } = await renderChat();

      await act(async () => result.current.ask({ question: 'E-5?' }));

      expect(sessionStorage.getItem('manuals:chat:v2:user-a')).toContain('No chat provider is available');
    });

    it('removes the stored history on clear', async () => {
      fakeAPI(() => Promise.resolve(ANSWER));
      const { result } = await renderChat();

      await act(async () => result.current.ask({ question: 'E-5?' }));
      act(() => result.current.clear());

      expect(sessionStorage.getItem('manuals:chat:v2:user-a')).toBeNull();
    });
  });

  it('renders no history on the server, where sessionStorage does not exist, so hydration matches', () => {
    fakeAPI(() => Promise.resolve(ANSWER));
    writeChatHistory('user-a', [{ id: '1', question: 'E-5?', categories: undefined, response: ANSWER }]);

    /**
     * Prints the number of exchanges the hook gives
     */
    const Probe = (): ReactNode => `${useChat().exchanges.length} exchanges`;
    const html = renderToString(
      <CurrentUserProvider userId="user-a">
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <Probe />
        </SWRConfig>
      </CurrentUserProvider>
    );

    expect(html).toBe('0 exchanges');
  });
});
