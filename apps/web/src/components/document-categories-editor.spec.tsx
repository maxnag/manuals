import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import type { ICategory } from '@manuals/shared';

import { request } from '../client/request';
import { DocumentCategoriesEditor } from './document-categories-editor';

jest.mock('../client/request');

const CATEGORIES: ICategory[] = [
  { category: 'Kitchen', documents: 3, languages: ['en'], selected: false },
  { category: 'oven', documents: 1, languages: ['en'], selected: false }
];

/**
 * Renders the editor of a manual of the given categories with its own SWR cache, once the categories of the workspace
 * are known
 *
 * @param {(categories: string[]) => Promise<void>} onSave
 * @param {string[]} categories
 *
 * @returns {Promise<{ onClose: jest.Mock }>}
 */
const renderEditor = async (
  onSave: (categories: string[]) => Promise<void> = () => Promise.resolve(),
  categories: string[] = ['oven']
): Promise<{ onClose: jest.Mock }> => {
  const onClose = jest.fn();

  render(<DocumentCategoriesEditor categories={categories} onSave={onSave} onClose={onClose} />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
    )
  });
  await screen.findByRole('button', { name: 'Kitchen 3' });

  return { onClose };
};

/**
 * The text field of the editor
 *
 * @returns {HTMLElement}
 */
const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Categories of the manual' });

describe('DocumentCategoriesEditor (unit)', () => {
  beforeEach(() => {
    jest.mocked(request).mockResolvedValue(CATEGORIES);
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('starts from the categories of the manual and offers every other category of the workspace', async () => {
    await renderEditor(undefined, ['oven']);

    expect(screen.getByRole('button', { name: 'Remove "oven"' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'oven 1' })).not.toBeInTheDocument();
  });

  it('saves the chosen categories in their order, a new one included, then closes', async () => {
    const onSave = jest.fn(() => Promise.resolve());
    const { onClose } = await renderEditor(onSave);

    await userEvent.type(field(), 'Bosch{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith(['oven', 'Bosch']);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('saves text left in the field when it names a category, under its stored spelling', async () => {
    const onSave = jest.fn(() => Promise.resolve());

    await renderEditor(onSave);
    await userEvent.type(field(), 'kitchen');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSave).toHaveBeenCalledWith(['oven', 'Kitchen']);
  });

  it.each([
    ['text that names no category', 'wa', 'Press Enter to add "wa" as a new category, or pick one of the suggestions'],
    ['no category at all', '{Backspace}', 'Add at least one category']
  ])('saves nothing for %s and says why', async (_case, typed, message) => {
    const onSave = jest.fn(() => Promise.resolve());
    const { onClose } = await renderEditor(onSave);

    await userEvent.type(field(), typed);
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open with the reason when the API refuses, ready to try again', async () => {
    const { onClose } = await renderEditor(() =>
      Promise.reject(new Error('The document is being processed, change its categories when processing ends'))
    );

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('The document is being processed, change its categories when processing ends')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('locks the field and both buttons while saving', async () => {
    await renderEditor(() => new Promise(() => undefined));

    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(field()).toBeDisabled();
  });

  it('closes on Cancel without saving', async () => {
    const onSave = jest.fn(() => Promise.resolve());
    const { onClose } = await renderEditor(onSave);

    await userEvent.type(field(), 'Bosch{Enter}');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });
});
