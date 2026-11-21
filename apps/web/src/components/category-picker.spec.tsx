import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, useState } from 'react';
import { SWRConfig } from 'swr';

import type { ICategory } from '@manuals/shared';

import { categoryKey } from '../client/category-rank';
import { request } from '../client/request';
import type { CategoryPickerModeType } from '../interfaces/category-picker.interface';
import { CategoryPicker } from './category-picker';

jest.mock('../client/request');

/**
 * Categories of the manuals of the fake workspace, each manual by its categories; reset before every test
 */
const api = {
  manuals: [] as string[][],
  error: undefined as Error | undefined
};

/**
 * GET /api/categories of the fake API, the way the API answers it: with a selection, the categories of the manuals
 * that have all of it, each counting only those manuals, and the selected ones themselves, marked, while any manual has
 * them; spellings are those of the manuals
 *
 * @param {string} path
 *
 * @returns {ICategory[]}
 */
const categoriesOf = (path: string): ICategory[] => {
  const selected = new URLSearchParams(path.split('?')[1] ?? '').getAll('selected').map(categoryKey);
  const matching = api.manuals.filter(manual => selected.every(name => manual.some(category => categoryKey(category) === name)));
  const names = [...new Set(api.manuals.flat())];

  return names
    .map(name => ({
      category: name,
      documents: matching.filter(manual => manual.includes(name)).length,
      languages: [],
      selected: selected.includes(categoryKey(name))
    }))
    .filter(category => category.documents > 0 || category.selected)
    .sort((left, right) => left.category.localeCompare(right.category));
};

/**
 * Props of the test page around the field
 */
interface IHarnessProps {
  readonly mode: CategoryPickerModeType;
  readonly initial?: string[];
  readonly disabled?: boolean;
  readonly onSelectedChange?: (selected: string[]) => void;
}

/**
 * The field with its state kept the way a form keeps it
 *
 * @param {IHarnessProps} props
 *
 * @returns {ReactNode}
 */
const Harness = ({ mode, initial = [], disabled, onSelectedChange }: IHarnessProps): ReactNode => {
  const [selected, setSelected] = useState<readonly string[]>(initial);
  const [query, setQuery] = useState('');

  return (
    <CategoryPicker
      mode={mode}
      label="Categories"
      selected={selected}
      onSelectedChange={next => {
        onSelectedChange?.(next);
        setSelected(next);
      }}
      query={query}
      onQueryChange={setQuery}
      disabled={disabled}
    />
  );
};

/**
 * Renders the field with its own SWR cache, so tests do not share data
 *
 * @param {IHarnessProps} props
 *
 * @returns {ReturnType<typeof render>}
 */
const renderPicker = (props: IHarnessProps): ReturnType<typeof render> =>
  render(<Harness {...props} />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
    )
  });

/**
 * The text field
 *
 * @returns {HTMLElement}
 */
const field = (): HTMLElement => screen.getByRole('textbox', { name: 'Categories' });

/**
 * Names of the chosen categories, as their remove buttons name them
 *
 * @returns {string[]}
 */
const tokens = (): string[] =>
  screen
    .queryAllByRole('button', { name: /^Remove / })
    .map(button => /^Remove "(.*)"$/.exec(button.getAttribute('aria-label') ?? '')?.[1] ?? '');

/**
 * Text of the offered chips, in order
 *
 * @returns {string[]}
 */
const chips = (): string[] =>
  screen
    .queryAllByRole('button')
    .filter(button => !button.getAttribute('aria-label')?.startsWith('Remove '))
    .map(button => button.textContent ?? '');

describe('CategoryPicker (unit)', () => {
  beforeEach(() => {
    api.manuals = [['Kitchen', 'oven'], ['Kitchen', 'microwave'], ['Kitchen', 'dishwasher'], ['washing']];
    api.error = undefined;
    jest
      .mocked(request)
      .mockImplementation((path: string) => (api.error ? Promise.reject(api.error) : Promise.resolve(categoriesOf(path))));
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('filter', () => {
    it('offers every category, the most manuals first, with "All manuals" while nothing is chosen', async () => {
      renderPicker({ mode: 'filter' });

      expect(await screen.findByText('Type to search 5 categories')).toBeInTheDocument();
      expect(chips()).toEqual(['Kitchen 3', 'dishwasher 1', 'microwave 1', 'oven 1', 'washing 1']);
      expect(field()).toHaveAttribute('placeholder', 'All manuals');
    });

    it('offers, once a category is chosen, only the categories of the manuals that have it, counting those manuals', async () => {
      renderPicker({ mode: 'filter' });

      await userEvent.click(await screen.findByRole('button', { name: 'Kitchen 3' }));

      await waitFor(() => expect(chips()).toEqual(['dishwasher 1', 'microwave 1', 'oven 1']));
      expect(tokens()).toEqual(['Kitchen']);
      expect(request).toHaveBeenCalledWith('categories?selected=Kitchen');
      expect(field()).toHaveFocus();
      expect(field()).not.toHaveAttribute('placeholder');
    });

    it('says how many manuals the choice matches when no category narrows it further', async () => {
      renderPicker({ mode: 'filter', initial: ['Kitchen', 'oven'] });

      expect(await screen.findByText('1 manual has all of these categories')).toBeInTheDocument();
      expect(chips()).toEqual([]);
    });

    it('picks the first chip on Enter and empties the text, without sending the form around it', async () => {
      const onSubmit = jest.fn();

      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <form
            onSubmit={event => {
              event.preventDefault();
              onSubmit();
            }}>
            <Harness mode="filter" />
          </form>
        </SWRConfig>
      );
      await screen.findByRole('button', { name: 'Kitchen 3' });

      await userEvent.type(field(), 'MICRO{Enter}');

      expect(tokens()).toEqual(['microwave']);
      expect(field()).toHaveValue('');
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it('creates no category: a name no manual has is no chip, and a comma after it chooses nothing', async () => {
      renderPicker({ mode: 'filter' });
      await screen.findByRole('button', { name: 'Kitchen 3' });

      await userEvent.type(field(), 'fridge');

      expect(chips()).toEqual([]);
      expect(screen.getByText('No category matches "fridge"')).toBeInTheDocument();

      await userEvent.type(field(), ',{Enter}');

      expect(tokens()).toEqual([]);
      expect(field()).toHaveValue('fridge');
    });

    it('chooses an existing category typed before a comma, under its own spelling', async () => {
      renderPicker({ mode: 'filter' });
      await screen.findByRole('button', { name: 'Kitchen 3' });

      await userEvent.type(field(), ' kitchen , ');

      expect(tokens()).toEqual(['Kitchen']);
      expect(field()).toHaveValue('');
    });

    it('drops a chosen category none of the manuals has anymore, and says so', async () => {
      const onSelectedChange = jest.fn();

      api.manuals = [['Kitchen', 'microwave']];
      renderPicker({ mode: 'filter', initial: ['Kitchen', 'oven'], onSelectedChange });

      expect(await screen.findByText('"oven" has no manuals anymore')).toBeInTheDocument();
      expect(onSelectedChange).toHaveBeenCalledWith(['Kitchen']);
      expect(tokens()).toEqual(['Kitchen']);
    });

    it('names every dropped category, and forgets the notice once the choice changes', async () => {
      api.manuals = [['hob']];
      renderPicker({ mode: 'filter', initial: ['oven', 'tv'] });

      expect(await screen.findByText('"oven", "tv" have no manuals anymore')).toBeInTheDocument();

      await userEvent.click(await screen.findByRole('button', { name: 'hob 1' }));

      expect(screen.queryByText(/no manuals anymore/)).not.toBeInTheDocument();
    });

    it('warns when the chosen categories still exist but no manual has all of them', async () => {
      renderPicker({ mode: 'filter', initial: ['washing', 'Kitchen'] });

      expect(await screen.findByText('No manual has all of these categories')).toBeInTheDocument();
      expect(tokens()).toEqual(['washing', 'Kitchen']);
    });

    it('shows why the categories could not be read', async () => {
      api.error = new Error('The API is unavailable');
      renderPicker({ mode: 'filter' });

      expect(await screen.findByText('The API is unavailable')).toBeInTheDocument();
    });
  });

  describe('assign', () => {
    it('offers every category of the workspace, not only those that go with the chosen ones', async () => {
      renderPicker({ mode: 'assign', initial: ['washing'] });

      await waitFor(() => expect(chips()).toEqual(['Kitchen 3', 'dishwasher 1', 'microwave 1', 'oven 1']));
      expect(request).toHaveBeenCalledWith('categories');
      expect(screen.getByText('Type to search 4 categories')).toBeInTheDocument();
    });

    it('offers a new category last, so Enter after a few letters picks an existing one', async () => {
      renderPicker({ mode: 'assign' });
      await screen.findByRole('button', { name: 'Kitchen 3' });

      await userEvent.type(field(), 'wa');

      expect(chips()).toEqual(['washing 1', 'dishwasher 1', 'microwave 1', '+ New "wa"']);

      await userEvent.keyboard('{Enter}');

      expect(tokens()).toEqual(['washing']);
    });

    it('creates a new category from its chip', async () => {
      renderPicker({ mode: 'assign' });
      await screen.findByRole('button', { name: 'Kitchen 3' });

      await userEvent.type(field(), '  Boiler ');
      await userEvent.click(screen.getByRole('button', { name: '+ New "Boiler"' }));

      expect(tokens()).toEqual(['Boiler']);
      expect(field()).toHaveValue('');
    });

    it.each([
      ['an existing category in another case', [], 'KITCHEN'],
      ['a category already chosen', ['new tag'], 'NEW TAG']
    ])('offers no new category for %s', async (_case, initial, typed) => {
      renderPicker({ mode: 'assign', initial });
      await screen.findByRole('button', { name: 'Kitchen 3' });

      await userEvent.type(field(), typed);

      expect(chips().some(chip => chip.startsWith('+ New'))).toBe(false);
    });

    it('chooses everything typed before each comma: existing categories under their own spelling, the rest as new', async () => {
      renderPicker({ mode: 'assign' });
      await screen.findByRole('button', { name: 'Kitchen 3' });

      await userEvent.type(field(), 'KITCHEN, ,new tag,oven');

      expect(tokens()).toEqual(['Kitchen', 'new tag']);
      expect(field()).toHaveValue('oven');
    });

    it('chooses at most the limit, then offers nothing and takes no more text', async () => {
      renderPicker({ mode: 'assign', initial: ['a', 'b', 'c'] });
      await screen.findByRole('button', { name: 'Kitchen 3' });

      await userEvent.type(field(), 'd,e,f,');

      expect(tokens()).toEqual(['a', 'b', 'c', 'd', 'e']);
      expect(chips()).toEqual([]);
      expect(screen.getByText('At most 5 categories')).toBeInTheDocument();
      expect(field()).toHaveAttribute('readonly');
    });

    it('tells how to add the first category of an empty workspace', async () => {
      api.manuals = [];
      renderPicker({ mode: 'assign' });

      expect(await screen.findByText('Type a category and press Enter')).toBeInTheDocument();
    });
  });

  describe('keys and buttons', () => {
    it('removes the last category on Backspace in an empty field, and none while there is text', async () => {
      renderPicker({ mode: 'assign', initial: ['oven', 'Kitchen'] });
      await screen.findByRole('button', { name: 'washing 1' });

      await userEvent.type(field(), 'x{Backspace}');

      expect(tokens()).toEqual(['oven', 'Kitchen']);

      await userEvent.keyboard('{Backspace}');

      expect(tokens()).toEqual(['oven']);
    });

    it('empties the text on Escape', async () => {
      renderPicker({ mode: 'assign' });

      await userEvent.type(field(), 'ov{Escape}');

      expect(field()).toHaveValue('');
    });

    it('removes a category with its × and puts the cursor back in the field', async () => {
      renderPicker({ mode: 'assign', initial: ['oven', 'Kitchen'] });

      await userEvent.click(screen.getByRole('button', { name: 'Remove "oven"' }));

      expect(tokens()).toEqual(['Kitchen']);
      expect(field()).toHaveFocus();
    });

    it('locks the field, the × and the chips', async () => {
      renderPicker({ mode: 'assign', initial: ['oven'], disabled: true });

      expect(await screen.findByRole('button', { name: 'Kitchen 3' })).toBeDisabled();
      expect(field()).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Remove "oven"' })).toBeDisabled();
    });
  });
});
