import type { IChatResponse } from '@manuals/shared';

import type { IExchange } from '../interfaces/chat-state.interface';
import {
  forgetChatHistories,
  readChatHistory,
  rememberChatScroll,
  subscribeChatHistory,
  takeChatScroll,
  writeChatHistory
} from './chat-history';

const USER = 'user-a';
const OTHER_USER = 'user-b';

/**
 * Answered exchange
 */
const exchange = (id: string): IExchange => ({
  id,
  question: `question ${id}`,
  categories: undefined,
  response: { answer: `answer ${id}` } as IChatResponse
});

/**
 * Simulates a new page load: the module, and the memory it holds, start again, sessionStorage stays
 */
const reloadModule = (): typeof import('./chat-history') => {
  let fresh: typeof import('./chat-history') | undefined;

  jest.isolateModules(() => {
    fresh = jest.requireActual<typeof import('./chat-history')>('./chat-history');
  });

  return fresh as typeof import('./chat-history');
};

describe('chat-history (unit)', () => {
  beforeEach(() => {
    forgetChatHistories();
    sessionStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('has no history for a user who has asked nothing, the same empty snapshot every time', () => {
    expect(readChatHistory(USER)).toEqual([]);
    expect(readChatHistory(USER)).toBe(readChatHistory(USER));
  });

  it('keeps a written history and gives the same array until it changes, as useSyncExternalStore needs', () => {
    writeChatHistory(USER, [exchange('1')]);

    const snapshot = readChatHistory(USER);

    expect(snapshot).toEqual([exchange('1')]);
    expect(readChatHistory(USER)).toBe(snapshot);
  });

  it('stores the history in sessionStorage under the user id, so a reload brings it back', () => {
    writeChatHistory(USER, [exchange('1')]);

    expect(JSON.parse(sessionStorage.getItem(`manuals:chat:v2:${USER}`) ?? 'null')).toEqual([exchange('1')]);
    expect(reloadModule().readChatHistory(USER)).toEqual([exchange('1')]);
  });

  it('never gives one user the history of another', () => {
    writeChatHistory(USER, [exchange('1')]);

    expect(readChatHistory(OTHER_USER)).toEqual([]);
    expect(reloadModule().readChatHistory(OTHER_USER)).toEqual([]);
  });

  it('keeps the newest 20 exchanges', () => {
    writeChatHistory(
      USER,
      Array.from({ length: 25 }, (_, index) => exchange(String(index)))
    );

    expect(readChatHistory(USER).map(kept => kept.id)).toEqual(Array.from({ length: 20 }, (_, index) => String(index)));
  });

  it('removes the stored copy when the history is emptied', () => {
    writeChatHistory(USER, [exchange('1')]);
    writeChatHistory(USER, []);

    expect(readChatHistory(USER)).toEqual([]);
    expect(sessionStorage.getItem(`manuals:chat:v2:${USER}`)).toBeNull();
  });

  it('tells every subscriber of a change until it unsubscribes', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeChatHistory(listener);

    writeChatHistory(USER, [exchange('1')]);
    unsubscribe();
    writeChatHistory(USER, []);

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps the history on screen when sessionStorage refuses it (private mode, a full storage)', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded', 'QuotaExceededError');
    });
    jest.spyOn(console, 'warn').mockImplementation();

    writeChatHistory(USER, [exchange('1')]);

    expect(readChatHistory(USER)).toEqual([exchange('1')]);
  });

  it('reads a damaged or foreign stored value as no history', () => {
    sessionStorage.setItem(`manuals:chat:v2:${USER}`, '{not json');
    sessionStorage.setItem(`manuals:chat:v2:${OTHER_USER}`, '{"an":"object"}');

    expect(readChatHistory(USER)).toEqual([]);
    expect(readChatHistory(OTHER_USER)).toEqual([]);
  });

  it('forgets every history of the tab and the scroll position on sign-out, and nothing else', () => {
    writeChatHistory(USER, [exchange('1')]);
    writeChatHistory(OTHER_USER, [exchange('2')]);
    rememberChatScroll();
    sessionStorage.setItem('unrelated', 'kept');

    forgetChatHistories();

    expect(readChatHistory(USER)).toEqual([]);
    expect(Object.keys(sessionStorage)).toEqual(['unrelated']);
  });

  describe('scroll position', () => {
    it('gives the remembered position once, then nothing', () => {
      window.scrollY = 640;
      rememberChatScroll();

      expect(takeChatScroll()).toBe(640);
      expect(takeChatScroll()).toBeNull();
    });

    it('is nothing when none was remembered or the stored value is not a number', () => {
      expect(takeChatScroll()).toBeNull();
      sessionStorage.setItem('manuals:chat-scroll', 'abc');
      expect(takeChatScroll()).toBeNull();
    });

    it('is nothing when sessionStorage cannot be read', () => {
      jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('Access denied', 'SecurityError');
      });

      expect(takeChatScroll()).toBeNull();
      expect(() => rememberChatScroll()).not.toThrow();
    });
  });
});
