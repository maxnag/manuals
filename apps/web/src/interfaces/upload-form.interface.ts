import type { DragEvent, SubmitEvent } from 'react';

/**
 * Text fields of the upload form
 */
export type UploadFieldType = 'category' | 'title' | 'languages';

/**
 * Drag-and-drop handlers of the drop zone, spread onto its element
 */
export interface IDropZoneHandlers {
  /**
   * Lets the browser drop here and highlights the zone unless the form is locked
   *
   * @var {(event: DragEvent<HTMLLabelElement>) => void}
   */
  readonly onDragOver: (event: DragEvent<HTMLLabelElement>) => void;

  /**
   * Removes the highlight
   *
   * @var {() => void}
   */
  readonly onDragLeave: () => void;

  /**
   * Takes the first dropped file unless the form is locked
   *
   * @var {(event: DragEvent<HTMLLabelElement>) => void}
   */
  readonly onDrop: (event: DragEvent<HTMLLabelElement>) => void;
}

/**
 * State and handlers of the PDF upload form
 */
export interface IUploadFormState {
  /**
   * The chosen PDF; null until a valid one is chosen
   *
   * @var {File | null}
   */
  readonly file: File | null;

  /**
   * Text of every field
   *
   * @var {Record<UploadFieldType, string>}
   */
  readonly values: Readonly<Record<UploadFieldType, string>>;

  /**
   * Whether a file is dragged over the drop zone
   *
   * @var {boolean}
   */
  readonly dragging: boolean;

  /**
   * Whether the file is being sent
   *
   * @var {boolean}
   */
  readonly busy: boolean;

  /**
   * Whether the whole form is locked: a file is being sent or a manual is still processing
   *
   * @var {boolean}
   */
  readonly locked: boolean;

  /**
   * Why the file was refused, locally or by the API
   *
   * @var {string | null}
   */
  readonly error: string | null;

  /**
   * Handlers of the drop zone
   *
   * @var {IDropZoneHandlers}
   */
  readonly dropZone: IDropZoneHandlers;

  /**
   * Checks a chosen file and keeps it when it is a PDF within the size limit
   *
   * @var {(file: File | undefined) => void}
   */
  readonly pickFile: (file: File | undefined) => void;

  /**
   * Sets the text of a field
   *
   * @var {(field: UploadFieldType, value: string) => void}
   */
  readonly change: (field: UploadFieldType, value: string) => void;

  /**
   * Sends the file with the trimmed fields
   *
   * @var {(event: SubmitEvent<HTMLFormElement>) => Promise<void>}
   */
  readonly submit: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
}
