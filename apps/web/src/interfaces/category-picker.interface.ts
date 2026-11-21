import type { KeyboardEvent } from 'react';

/**
 * What a category field is for: "filter" narrows a question to the manuals that have every chosen category and
 * offers only categories that exist with them; "assign" gives a manual its categories and can create new ones
 */
export type CategoryPickerModeType = 'filter' | 'assign';

/**
 * Props of a category field
 */
export interface ICategoryPickerProps {
  /**
   * What the field is for
   *
   * @var {CategoryPickerModeType}
   */
  readonly mode: CategoryPickerModeType;

  /**
   * Accessible name of the text field, also shown above it
   *
   * @var {string}
   */
  readonly label: string;

  /**
   * Chosen categories, in the order chosen
   *
   * @var {string[]}
   */
  readonly selected: readonly string[];

  /**
   * Called with the new choice
   *
   * @var {(selected: string[]) => void}
   */
  readonly onSelectedChange: (selected: string[]) => void;

  /**
   * Text typed and not chosen yet; the form decides what to do with it when it is sent
   *
   * @var {string}
   */
  readonly query: string;

  /**
   * Called with the typed text
   *
   * @var {(query: string) => void}
   */
  readonly onQueryChange: (query: string) => void;

  /**
   * Whether the field is locked
   *
   * @var {boolean}
   */
  readonly disabled?: boolean;
}

/**
 * A category offered under the field
 */
export interface ICategoryChip {
  /**
   * Category name as the workspace stores it, or as typed for a new one
   *
   * @var {string}
   */
  readonly name: string;

  /**
   * Manuals of the category (with the chosen ones, in a filter); null for a new category
   *
   * @var {number | null}
   */
  readonly documents: number | null;
}

/**
 * What a category field shows and how it reacts
 */
export interface ICategoryPickerState {
  /**
   * Categories offered, the best first; a new one, in "assign", last
   *
   * @var {ICategoryChip[]}
   */
  readonly chips: readonly ICategoryChip[];

  /**
   * Line under the chips: how many categories there are to search, or why there is nothing to offer
   *
   * @var {string | null}
   */
  readonly caption: string | null;

  /**
   * Whether the line is a warning rather than a hint
   *
   * @var {boolean}
   */
  readonly warning: boolean;

  /**
   * Whether no more categories can be chosen
   *
   * @var {boolean}
   */
  readonly full: boolean;

  /**
   * Chooses an offered category and empties the text
   *
   * @var {(name: string) => void}
   */
  readonly pick: (name: string) => void;

  /**
   * Removes a chosen category
   *
   * @var {(name: string) => void}
   */
  readonly remove: (name: string) => void;

  /**
   * Takes the typed text without leading spaces; a separator in it chooses what comes before it
   *
   * @var {(value: string) => void}
   */
  readonly type: (value: string) => void;

  /**
   * Enter chooses the first chip, Backspace in an empty field removes the last category, Escape empties the field
   *
   * @var {(event: KeyboardEvent<HTMLInputElement>) => void}
   */
  readonly keyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}
