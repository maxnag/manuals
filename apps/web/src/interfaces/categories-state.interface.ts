import type { ICategory } from '@manuals/shared';

/**
 * A category list as it is being read
 */
export interface ICategoriesState {
  /**
   * The list; the previous one while the next is read, undefined until the first response
   *
   * @var {ICategory[] | undefined}
   */
  readonly categories: readonly ICategory[] | undefined;

  /**
   * Why the list could not be read
   *
   * @var {Error | undefined}
   */
  readonly error: Error | undefined;

  /**
   * Whether the list of this selection is still being read
   *
   * @var {boolean}
   */
  readonly isLoading: boolean;
}
