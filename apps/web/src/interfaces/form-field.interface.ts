/**
 * What a form hands to one of its text fields: the value, its error and the change handlers
 */
export interface IFormFieldBinding {
  /**
   * Name of the input; the form focuses the first invalid field by it
   *
   * @var {string}
   */
  readonly name: string;

  /**
   * Current text of the field
   *
   * @var {string}
   */
  readonly value: string;

  /**
   * Message shown under the field; undefined while the field is valid or not checked yet
   *
   * @var {string | undefined}
   */
  readonly error: string | undefined;

  /**
   * Called with the new text on every change
   *
   * @var {(value: string) => void}
   */
  readonly onChange: (value: string) => void;

  /**
   * Called when the field loses focus
   *
   * @var {() => void}
   */
  readonly onBlur: () => void;
}

/**
 * Props of one labelled text field
 */
export interface IFormFieldProps extends IFormFieldBinding {
  /**
   * Visible label, also the accessible name of the input
   *
   * @var {string}
   */
  readonly label: string;

  /**
   * Input type; text when omitted
   *
   * @var {'text' | 'email' | 'password'}
   */
  readonly type?: 'text' | 'email' | 'password';

  /**
   * Autofill hint for the browser and password managers
   *
   * @var {string}
   */
  readonly autoComplete: string;

  /**
   * Longest accepted text, the same limit as the API's
   *
   * @var {number}
   */
  readonly maxLength: number;

  /**
   * Shown under the field while it has no error
   *
   * @var {string}
   */
  readonly hint?: string;
}
