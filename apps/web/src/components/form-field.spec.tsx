import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { IFormFieldProps } from '../interfaces/form-field.interface';
import { FormField } from './form-field';

/**
 * Renders a field with valid defaults unless overridden
 *
 * @param {Partial<IFormFieldProps>} overrides
 *
 * @returns {ReturnType<typeof render>}
 */
const renderField = (overrides: Partial<IFormFieldProps> = {}): ReturnType<typeof render> =>
  render(
    <FormField
      name="email"
      label="Email"
      value=""
      autoComplete="email"
      maxLength={254}
      error={undefined}
      onChange={jest.fn()}
      onBlur={jest.fn()}
      {...overrides}
    />
  );

describe('FormField (unit)', () => {
  it('is an input named by its label, with the given type, autofill hint and length limit', () => {
    renderField({ type: 'email', value: 'jane@example.com' });

    const input = screen.getByLabelText('Email');

    expect(input).toHaveValue('jane@example.com');
    expect(input).toHaveAttribute('type', 'email');
    expect(input).toHaveAttribute('name', 'email');
    expect(input).toHaveAttribute('autocomplete', 'email');
    expect(input).toHaveAttribute('maxlength', '254');
  });

  it('is a text input by default', () => {
    renderField();

    expect(screen.getByLabelText('Email')).toHaveAttribute('type', 'text');
  });

  it('reports every change with the new text, and leaving the field', async () => {
    const onChange = jest.fn();
    const onBlur = jest.fn();
    const user = userEvent.setup();

    renderField({ onChange, onBlur });
    await user.type(screen.getByLabelText('Email'), 'j');
    await user.tab();

    expect(onChange).toHaveBeenCalledWith('j');
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('shows the hint as the description of a valid field', () => {
    renderField({ hint: 'At least 8 characters' });

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('At least 8 characters');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'false');
  });

  it('shows the error instead of the hint and marks the field invalid', () => {
    renderField({ hint: 'At least 8 characters', error: 'Enter your email' });

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('Enter your email');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('At least 8 characters')).not.toBeInTheDocument();
  });

  it('has no description without a hint or an error', () => {
    renderField();

    expect(screen.getByLabelText('Email')).not.toHaveAttribute('aria-describedby');
  });
});
