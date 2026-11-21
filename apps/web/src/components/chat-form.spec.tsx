import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ICategory } from '@manuals/shared';

import { ChatForm } from './chat-form';

const CATEGORIES: ICategory[] = [
  { category: 'hob', documents: 1, languages: ['en'], selected: false },
  { category: 'oven', documents: 2, languages: ['uk', 'en'], selected: false }
];

/**
 * Renders the form, free to ask, with no history unless overridden
 *
 * @param {Partial<Parameters<typeof ChatForm>[0]>} overrides
 *
 * @returns {{ onAsk: jest.Mock; onClear: jest.Mock }}
 */
const renderForm = (overrides: Partial<Parameters<typeof ChatForm>[0]> = {}): { onAsk: jest.Mock; onClear: jest.Mock } => {
  const onAsk = jest.fn();
  const onClear = jest.fn();

  render(<ChatForm categories={CATEGORIES} asking={false} canClear={false} onAsk={onAsk} onClear={onClear} {...overrides} />);

  return { onAsk, onClear };
};

/**
 * The question field
 *
 * @returns {HTMLElement}
 */
const questionField = (): HTMLElement => screen.getByRole('textbox', { name: 'Question' });

describe('ChatForm (unit)', () => {
  it('offers all manuals and every category with its manual count', () => {
    renderForm();

    expect(screen.getAllByRole('option').map(option => option.textContent)).toEqual(['All manuals', 'hob (1)', 'oven (2)']);
    expect(screen.getByRole('combobox')).toHaveValue('');
  });

  it('asks the trimmed question on Enter, without a category for all manuals, and empties the field', async () => {
    const { onAsk } = renderForm();

    await userEvent.type(questionField(), '  What does E-5 mean?  {Enter}');

    expect(onAsk).toHaveBeenCalledWith({ question: 'What does E-5 mean?' });
    expect(questionField()).toHaveValue('');
  });

  it('asks with the chosen category, and keeps it for the next question', async () => {
    const { onAsk } = renderForm();

    await userEvent.selectOptions(screen.getByRole('combobox'), 'oven');
    await userEvent.type(questionField(), 'E-5?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(onAsk).toHaveBeenCalledWith({ question: 'E-5?', categories: ['oven'] });
    expect(screen.getByRole('combobox')).toHaveValue('oven');
  });

  it('starts a new line on Shift+Enter instead of asking', async () => {
    const { onAsk } = renderForm();

    await userEvent.type(questionField(), 'line one{Shift>}{Enter}{/Shift}line two');

    expect(questionField()).toHaveValue('line one\nline two');
    expect(onAsk).not.toHaveBeenCalled();
  });

  it('does not ask on the Enter that confirms an IME composition', () => {
    const { onAsk } = renderForm();

    fireEvent.change(questionField(), { target: { value: '漢字' } });
    fireEvent.keyDown(questionField(), { key: 'Enter', isComposing: true });

    expect(onAsk).not.toHaveBeenCalled();
    expect(questionField()).toHaveValue('漢字');
  });

  it('does not ask a blank question', async () => {
    const { onAsk } = renderForm();

    await userEvent.type(questionField(), '   {Enter}');

    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled();
    expect(onAsk).not.toHaveBeenCalled();
  });

  it('is locked while an answer is being written', () => {
    renderForm({ asking: true, canClear: true });

    expect(questionField()).toBeDisabled();
    expect(screen.getByRole('combobox')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Answering…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear chat' })).toBeDisabled();
  });

  it('offers no "Clear chat" without a history', () => {
    renderForm();

    expect(screen.queryByRole('button', { name: 'Clear chat' })).not.toBeInTheDocument();
  });

  it('clears through the page and focuses the question', async () => {
    const { onClear } = renderForm({ canClear: true });

    await userEvent.click(screen.getByRole('button', { name: 'Clear chat' }));

    expect(onClear).toHaveBeenCalledTimes(1);
    expect(questionField()).toHaveFocus();
  });
});
