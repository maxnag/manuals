import type { ReactNode } from 'react';

import type { IFormFieldProps } from '../interfaces/form-field.interface';

/**
 * Labelled text field with its error, or a hint while it is valid; the message is the input's accessible description
 *
 * @param {IFormFieldProps} props
 *
 * @returns {ReactNode}
 */
export const FormField = ({
  name,
  label,
  value,
  type = 'text',
  autoComplete,
  maxLength,
  error,
  hint,
  onChange,
  onBlur
}: IFormFieldProps): ReactNode => {
  const message = error ?? hint;
  const id = `field-${name}`;

  return (
    <div className="text-sm">
      <label htmlFor={id} className="mb-1 block text-zinc-600 dark:text-zinc-400">
        {label}
      </label>
      <input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        maxLength={maxLength}
        value={value}
        onChange={event => onChange(event.target.value)}
        onBlur={onBlur}
        aria-invalid={error !== undefined}
        aria-describedby={message ? `${id}-message` : undefined}
        className={`w-full rounded border bg-transparent px-2 py-1.5 outline-none transition-colors disabled:opacity-50 ${
          error
            ? 'border-red-500 focus:ring-2 focus:ring-red-500/30 dark:border-red-400'
            : 'border-zinc-300 focus:border-zinc-500 focus:ring-2 focus:ring-zinc-500/20 dark:border-zinc-700'
        }`}
      />
      {message && (
        <span id={`${id}-message`} className={`mt-1 block text-xs ${error ? 'text-red-600 dark:text-red-400' : 'text-zinc-500'}`}>
          {message}
        </span>
      )}
    </div>
  );
};
