import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import type { ICategory } from '@manuals/shared';

import { request } from '../client/request';
import { ChatForm } from './chat-form';

jest.mock('../client/request');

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

  render(<ChatForm asking={false} canClear={false} onAsk={onAsk} onClear={onClear} {...overrides} />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
    )
  });

  return { onAsk, onClear };
};

/**
 * The question field
 *
 * @returns {HTMLElement}
 */
const questionField = (): HTMLElement => screen.getByRole('textbox', { name: 'Question' });

describe('ChatForm (unit)', () => {
  beforeEach(() => {
    jest.mocked(request).mockImplementation((path: string) => {
      const selected = new URLSearchParams(path.split('?')[1] ?? '').getAll('selected');

      return Promise.resolve(CATEGORIES.map(category => ({ ...category, selected: selected.includes(category.category) })));
    });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('offers all manuals and every category with its manual count', async () => {
    renderForm();

    expect(await screen.findByRole('button', { name: 'oven 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'hob 1' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Categories' })).toHaveAttribute('placeholder', 'All manuals');
  });

  it('asks the trimmed question on Enter, without a category for all manuals, and empties the field', async () => {
    const { onAsk } = renderForm();

    await userEvent.type(questionField(), '  What does E-5 mean?  {Enter}');

    expect(onAsk).toHaveBeenCalledWith({ question: 'What does E-5 mean?' });
    expect(questionField()).toHaveValue('');
  });

  it('asks with the chosen categories, and keeps them for the next question', async () => {
    const { onAsk } = renderForm();

    await userEvent.click(await screen.findByRole('button', { name: 'oven 2' }));
    await userEvent.click(await screen.findByRole('button', { name: 'hob 1' }));
    await userEvent.type(questionField(), 'E-5?');
    await userEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(onAsk).toHaveBeenCalledWith({ question: 'E-5?', categories: ['oven', 'hob'] });
    expect(screen.getByRole('button', { name: 'Remove "oven"' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove "hob"' })).toBeInTheDocument();
  });

  it('does not take text typed into the category field and not chosen as a category', async () => {
    const { onAsk } = renderForm();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Categories' }), 'ov');
    await userEvent.type(questionField(), 'E-5?{Enter}');

    expect(onAsk).toHaveBeenCalledWith({ question: 'E-5?' });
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
    expect(screen.getByRole('textbox', { name: 'Categories' })).toBeDisabled();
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
