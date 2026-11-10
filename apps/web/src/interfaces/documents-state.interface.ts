import type { IDocument } from '@manuals/shared';

/**
 * Manuals of the workspace and what the "My manuals" page can do with them
 */
export interface IDocumentsState {
  /**
   * The list; undefined until the first response
   *
   * @var {IDocument[] | undefined}
   */
  readonly documents: readonly IDocument[] | undefined;

  /**
   * Why the list could not be read
   *
   * @var {Error | undefined}
   */
  readonly error: Error | undefined;

  /**
   * Whether the first read is still running
   *
   * @var {boolean}
   */
  readonly isLoading: boolean;

  /**
   * Categories the workspace already has, sorted
   *
   * @var {string[]}
   */
  readonly categories: readonly string[];

  /**
   * A manual that is still queued or processing
   *
   * @var {IDocument | undefined}
   */
  readonly processing: IDocument | undefined;

  /**
   * Key of the upload form: changes once an uploaded manual is ready, so the form is recreated empty
   *
   * @var {number}
   */
  readonly uploadFormKey: number;

  /**
   * Puts an accepted upload on the list and follows its processing
   *
   * @var {(document: IDocument) => void}
   */
  readonly onUploaded: (document: IDocument) => void;

  /**
   * Deletes a manual and takes it off the list
   *
   * @var {(id: string) => Promise<void>}
   */
  readonly remove: (id: string) => Promise<void>;

  /**
   * Reads the list again after an error
   *
   * @var {() => void}
   */
  readonly retry: () => void;
}
