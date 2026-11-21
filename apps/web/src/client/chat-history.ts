import {
  CHAT_HISTORY_FORMAT_VERSION,
  CHAT_HISTORY_MAX_EXCHANGES,
  CHAT_HISTORY_STORAGE_PREFIX,
  CHAT_SCROLL_STORAGE_KEY
} from '../constants';
import type { IExchange } from '../interfaces/chat-state.interface';

/**
 * History of a user who has not asked anything; one instance, so an empty history is always the same snapshot
 */
const NO_EXCHANGES: readonly IExchange[] = [];

/**
 * Histories read on this page load, by user id: the source of truth for the page, sessionStorage only keeps a copy
 * for the next load. A failed write (private mode, a full storage) then loses the history on reload, not on screen
 */
const histories = new Map<string, readonly IExchange[]>();

/**
 * Components that show a history, told when one changes
 */
const listeners = new Set<() => void>();

/**
 * sessionStorage key of a user's history
 *
 * @param {string} userId
 *
 * @returns {string}
 */
const storageKey = (userId: string): string => `${CHAT_HISTORY_STORAGE_PREFIX}v${CHAT_HISTORY_FORMAT_VERSION}:${userId}`;

/**
 * History stored in this tab; an unreadable or damaged one is no history
 *
 * @param {string} userId
 *
 * @returns {readonly IExchange[]}
 */
const loadHistory = (userId: string): readonly IExchange[] => {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(storageKey(userId)) ?? '[]');

    return Array.isArray(stored) && stored.length > 0 ? (stored as IExchange[]) : NO_EXCHANGES;
  } catch {
    return NO_EXCHANGES;
  }
};

/**
 * Subscribes a component to history changes, in the form useSyncExternalStore takes
 *
 * @param {() => void} listener
 *
 * @returns {() => void} Unsubscribes
 */
export const subscribeChatHistory = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
};

/**
 * History of a user in this tab, the newest exchange first; the same array until it changes, as useSyncExternalStore
 * requires of a snapshot
 *
 * @param {string} userId
 *
 * @returns {readonly IExchange[]}
 */
export const readChatHistory = (userId: string): readonly IExchange[] => {
  const known = histories.get(userId);

  if (known) {
    return known;
  }

  const loaded = loadHistory(userId);

  histories.set(userId, loaded);

  return loaded;
};

/**
 * Replaces a user's history, keeping the newest CHAT_HISTORY_MAX_EXCHANGES; an empty one removes the stored copy
 *
 * @param {string} userId
 * @param {readonly IExchange[]} exchanges The newest first
 *
 * @returns {void}
 */
export const writeChatHistory = (userId: string, exchanges: readonly IExchange[]): void => {
  const kept = exchanges.length > 0 ? exchanges.slice(0, CHAT_HISTORY_MAX_EXCHANGES) : NO_EXCHANGES;

  histories.set(userId, kept);

  try {
    if (kept.length > 0) {
      sessionStorage.setItem(storageKey(userId), JSON.stringify(kept));
    } else {
      sessionStorage.removeItem(storageKey(userId));
    }
  } catch (error) {
    console.warn(`The chat history is not kept for reload: ${error instanceof Error ? error.message : String(error)}`);
  }

  listeners.forEach(listener => listener());
};

/**
 * Forgets every chat history of this tab and the remembered scroll position: on sign-out, so the next user of the
 * browser does not see them
 *
 * @returns {void}
 */
export const forgetChatHistories = (): void => {
  histories.clear();

  try {
    Object.keys(sessionStorage)
      .filter(key => key.startsWith(CHAT_HISTORY_STORAGE_PREFIX) || key === CHAT_SCROLL_STORAGE_KEY)
      .forEach(key => sessionStorage.removeItem(key));
  } catch {
    return;
  }
};

/**
 * Remembers where the chat is scrolled to, before leaving it for a manual
 *
 * @returns {void}
 */
export const rememberChatScroll = (): void => {
  try {
    sessionStorage.setItem(CHAT_SCROLL_STORAGE_KEY, String(Math.round(window.scrollY)));
  } catch {
    return;
  }
};

/**
 * Scroll position the chat was left at, once: a later visit to the chat starts at the top
 *
 * @returns {number | null}
 */
export const takeChatScroll = (): number | null => {
  try {
    const stored = sessionStorage.getItem(CHAT_SCROLL_STORAGE_KEY);

    sessionStorage.removeItem(CHAT_SCROLL_STORAGE_KEY);

    return stored === null || !Number.isFinite(+stored) ? null : +stored;
  } catch {
    return null;
  }
};
