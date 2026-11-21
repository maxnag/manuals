import type { ICategory, IChatRequest, IChatResponse } from '@manuals/shared';

/**
 * A question of the chat and what came back for it
 */
export interface IExchange {
  /**
   * Id of the exchange in this tab
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * Question as the user asked it, trimmed
   *
   * @var {string}
   */
  readonly question: string;

  /**
   * Categories the question was restricted to: the manuals that have all of them; undefined or empty for all manuals
   *
   * @var {string[] | undefined}
   */
  readonly categories: readonly string[] | undefined;

  /**
   * Answer; absent while it is being generated or when the request failed
   *
   * @var {IChatResponse}
   */
  readonly response?: IChatResponse;

  /**
   * Why the request failed
   *
   * @var {string}
   */
  readonly error?: string;
}

/**
 * Categories to ask about and the questions asked in this tab
 */
export interface IChatState {
  /**
   * Every category of the manuals; none means there is no manual to ask about. Undefined until the first response
   *
   * @var {ICategory[] | undefined}
   */
  readonly categories: readonly ICategory[] | undefined;

  /**
   * Why the categories could not be read
   *
   * @var {Error | undefined}
   */
  readonly categoriesError: Error | undefined;

  /**
   * Whether the categories are still being read
   *
   * @var {boolean}
   */
  readonly isLoading: boolean;

  /**
   * Questions with their answers, the newest first
   *
   * @var {IExchange[]}
   */
  readonly exchanges: readonly IExchange[];

  /**
   * Whether a question is waiting for its answer; questions go one at a time
   *
   * @var {boolean}
   */
  readonly asking: boolean;

  /**
   * Puts the question on top and fills in the answer or the error when it comes
   *
   * @var {(chatRequest: IChatRequest) => Promise<void>}
   */
  readonly ask: (chatRequest: IChatRequest) => Promise<void>;

  /**
   * Empties the history of this tab
   *
   * @var {() => void}
   */
  readonly clear: () => void;
}
