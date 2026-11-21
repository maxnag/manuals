import { type RenderHookResult, act, renderHook, waitFor } from '@testing-library/react';
import { type DragEvent, type ReactNode, type SubmitEvent, createElement } from 'react';
import { SWRConfig } from 'swr';

import { DocumentStatusEnum, type ICategory, type IDocument } from '@manuals/shared';

import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import type { IUploadFormState } from '../interfaces/upload-form.interface';
import { useUploadForm } from './use-upload-form';

jest.mock('../client/request');

const UPLOADED: IDocument = {
  id: 'd1',
  source_file: 'oven.pdf',
  title: null,
  categories: ['oven'],
  appliance: null,
  languages: [],
  status: DocumentStatusEnum.PENDING,
  error: null,
  page_count: null,
  chunk_count: 0,
  created_at: '2026-11-10T10:00:00.000Z',
  updated_at: '2026-11-10T10:00:00.000Z'
};

const PDF = new File(['%PDF-1.7'], 'oven.pdf', { type: 'application/pdf' });

const CATEGORIES: ICategory[] = [{ category: 'Kitchen', documents: 2, languages: ['en'], selected: false }];

/**
 * Fake API: every category of the workspace, and an upload answered by the given handler
 *
 * @param {() => Promise<unknown>} upload
 *
 * @returns {void}
 */
const fakeAPI = (upload: () => Promise<unknown>): void => {
  jest.mocked(request).mockImplementation((path: string) => (path.startsWith('categories') ? Promise.resolve(CATEGORIES) : upload()));
};

/**
 * Props of the hook: the manual in progress and the upload callback
 */
interface IProps {
  readonly processing: IDocument | undefined;
}

/**
 * Renders the hook with nothing in progress unless given
 *
 * @param {jest.Mock} onUploaded
 * @param {IDocument | undefined} processing
 *
 * @returns {RenderHookResult<IUploadFormState, IProps>}
 */
const renderForm = (onUploaded: jest.Mock = jest.fn(), processing?: IDocument): RenderHookResult<IUploadFormState, IProps> =>
  renderHook(({ processing: current }: IProps) => useUploadForm(current, onUploaded), {
    initialProps: { processing },
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(SWRConfig, { value: { provider: () => new Map(), dedupingInterval: 0 } }, children)
  });

/**
 * Drag event over the drop zone carrying the given files
 *
 * @param {File[]} files
 *
 * @returns {{ event: DragEvent<HTMLLabelElement>; preventDefault: jest.Mock }}
 */
const dragEvent = (files: File[] = []): { event: DragEvent<HTMLLabelElement>; preventDefault: jest.Mock } => {
  const preventDefault = jest.fn();

  return { event: { preventDefault, dataTransfer: { files } } as unknown as DragEvent<HTMLLabelElement>, preventDefault };
};

/**
 * Submit event of the form
 *
 * @returns {SubmitEvent<HTMLFormElement>}
 */
const submitEvent = (): SubmitEvent<HTMLFormElement> => ({ preventDefault: jest.fn() }) as unknown as SubmitEvent<HTMLFormElement>;

/**
 * Form data the hook sent to the API
 *
 * @returns {FormData}
 */
const sentFormData = (): FormData => jest.mocked(request).mock.calls.find(([path]) => path === 'documents')?.[1]?.body as FormData;

describe('useUploadForm (unit)', () => {
  beforeEach(() => {
    fakeAPI(() => Promise.resolve(UPLOADED));
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('starts empty and unlocked', () => {
    const { result } = renderForm();

    expect(result.current).toEqual(
      expect.objectContaining({
        file: null,
        values: { title: '', languages: '' },
        categories: [],
        categoryQuery: '',
        busy: false,
        locked: false,
        error: null
      })
    );
  });

  describe('file', () => {
    it('keeps a chosen PDF', () => {
      const { result } = renderForm();

      act(() => result.current.pickFile(PDF));

      expect(result.current.file).toBe(PDF);
      expect(result.current.error).toBeNull();
    });

    it('refuses a file that is not a PDF and forgets the previous one', () => {
      const { result } = renderForm();

      act(() => result.current.pickFile(PDF));
      act(() => result.current.pickFile(new File(['x'], 'notes.txt', { type: 'text/plain' })));

      expect(result.current.file).toBeNull();
      expect(result.current.error).toBe('Only PDF files can be uploaded');
    });

    it('ignores a cancelled file dialog', () => {
      const { result } = renderForm();

      act(() => result.current.pickFile(PDF));
      act(() => result.current.pickFile(undefined));

      expect(result.current.file).toBe(PDF);
    });
  });

  describe('drop zone', () => {
    it('highlights while a file is dragged over, and lets the browser drop', () => {
      const { result } = renderForm();
      const { event, preventDefault } = dragEvent();

      act(() => result.current.dropZone.onDragOver(event));

      expect(result.current.dragging).toBe(true);
      expect(preventDefault).toHaveBeenCalled();

      act(() => result.current.dropZone.onDragLeave());

      expect(result.current.dragging).toBe(false);
    });

    it('takes the first dropped file and stops the browser from opening it', () => {
      const { result } = renderForm();
      const { event, preventDefault } = dragEvent([PDF, new File(['x'], 'second.pdf', { type: 'application/pdf' })]);

      act(() => result.current.dropZone.onDrop(event));

      expect(result.current.file).toBe(PDF);
      expect(result.current.dragging).toBe(false);
      expect(preventDefault).toHaveBeenCalled();
    });

    it('neither highlights nor takes a file while locked', () => {
      const { result } = renderForm(jest.fn(), UPLOADED);

      act(() => result.current.dropZone.onDragOver(dragEvent().event));
      act(() => result.current.dropZone.onDrop(dragEvent([PDF]).event));

      expect(result.current.dragging).toBe(false);
      expect(result.current.file).toBeNull();
    });
  });

  it('is locked while a manual is processing, and unlocked when it is done', () => {
    const { result, rerender } = renderForm(jest.fn(), UPLOADED);

    expect(result.current.locked).toBe(true);

    rerender({ processing: undefined });

    expect(result.current.locked).toBe(false);
  });

  it('keeps the text of each field', () => {
    const { result } = renderForm();

    act(() => result.current.change('title', 'Oven'));
    act(() => result.current.change('languages', 'uk,en'));
    act(() => result.current.setCategories(['oven']));
    act(() => result.current.setCategoryQuery('kit'));

    expect(result.current.values).toEqual({ title: 'Oven', languages: 'uk,en' });
    expect(result.current.categories).toEqual(['oven']);
    expect(result.current.categoryQuery).toBe('kit');
  });

  describe('submit', () => {
    it('asks for a file first and sends nothing', async () => {
      const { result } = renderForm();

      await act(async () => result.current.submit(submitEvent()));

      expect(result.current.error).toBe('Choose a PDF first');
      expect(request).not.toHaveBeenCalledWith('documents', expect.anything());
    });

    it('sends the file with trimmed fields, leaves out the empty ones and hands over the accepted document', async () => {
      const onUploaded = jest.fn();
      const { result } = renderForm(onUploaded);

      act(() => result.current.pickFile(PDF));
      act(() => result.current.setCategories(['oven', 'kitchen']));
      act(() => result.current.change('title', '   '));
      await act(async () => result.current.submit(submitEvent()));

      expect(sentFormData().getAll('categories')).toEqual(['oven', 'kitchen']);
      expect(sentFormData().has('title')).toBe(false);
      expect(onUploaded).toHaveBeenCalledWith(UPLOADED);
      expect(result.current.busy).toBe(false);
      expect(result.current.categories).toEqual(['oven', 'kitchen']);
    });

    it('is busy and locked while the file is being sent', async () => {
      const { result } = renderForm();
      let finish = (_value: unknown): void => undefined;

      fakeAPI(() => new Promise(resolve => (finish = resolve)));
      act(() => result.current.pickFile(PDF));
      act(() => result.current.setCategories(['oven']));

      let submitted: Promise<void> = Promise.resolve();

      act(() => {
        submitted = result.current.submit(submitEvent());
      });

      expect(result.current.busy).toBe(true);
      expect(result.current.locked).toBe(true);

      await act(async () => {
        finish(UPLOADED);
        await submitted;
      });

      expect(result.current.locked).toBe(false);
    });

    it('shows why the API refused and keeps everything for a retry', async () => {
      const onUploaded = jest.fn();
      const { result } = renderForm(onUploaded);

      fakeAPI(() => Promise.reject(new RequestError(400, 'languages must be comma-separated ISO 639-1 codes')));
      act(() => result.current.pickFile(PDF));
      act(() => result.current.setCategories(['oven']));
      await act(async () => result.current.submit(submitEvent()));

      expect(result.current.error).toBe('languages must be comma-separated ISO 639-1 codes');
      expect(result.current.file).toBe(PDF);
      expect(result.current.busy).toBe(false);
      expect(onUploaded).not.toHaveBeenCalled();
    });

    it('gives a generic reason when the failure is not an Error', async () => {
      const { result } = renderForm();

      act(() => result.current.pickFile(PDF));
      act(() => result.current.setCategories(['oven']));
      jest.mocked(request).mockRejectedValueOnce('network down');
      await act(async () => result.current.submit(submitEvent()));

      expect(result.current.error).toBe('Upload failed');
    });
  });

  describe('text left in the category field', () => {
    /**
     * Renders the form with a PDF and the chosen categories, once every category of the workspace is known
     *
     * @param {string[]} chosen
     * @param {string} typed
     *
     * @returns {Promise<RenderHookResult<IUploadFormState, IProps>>}
     */
    const fillForm = async (chosen: string[], typed: string): Promise<RenderHookResult<IUploadFormState, IProps>> => {
      const hook = renderForm();

      await waitFor(() => expect(request).toHaveBeenCalledWith('categories'));
      await act(() => Promise.resolve());
      act(() => hook.result.current.pickFile(PDF));
      act(() => hook.result.current.setCategories(chosen));
      act(() => hook.result.current.setCategoryQuery(typed));

      return hook;
    };

    it('is sent as the category of the workspace it names, under its stored spelling, and becomes chosen', async () => {
      const { result } = await fillForm(['oven'], ' kitchen ');

      await act(async () => result.current.submit(submitEvent()));

      expect(sentFormData().getAll('categories')).toEqual(['oven', 'Kitchen']);
      expect(result.current.categories).toEqual(['oven', 'Kitchen']);
      expect(result.current.categoryQuery).toBe('');
    });

    it('is enough without a chosen category when it names one', async () => {
      const { result } = await fillForm([], 'KITCHEN');

      await act(async () => result.current.submit(submitEvent()));

      expect(sentFormData().getAll('categories')).toEqual(['Kitchen']);
    });

    it('is sent once when it repeats a chosen category', async () => {
      const { result } = await fillForm(['new tag'], 'NEW TAG');

      await act(async () => result.current.submit(submitEvent()));

      expect(sentFormData().getAll('categories')).toEqual(['new tag']);
    });

    it('is left out when the most categories are chosen', async () => {
      const { result } = await fillForm(['a', 'b', 'c', 'd', 'e'], 'Kitchen');

      await act(async () => result.current.submit(submitEvent()));

      expect(sentFormData().getAll('categories')).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('is refused when it names no category: a few letters are a category not picked yet, not a new one', async () => {
      const { result } = await fillForm(['oven'], 'wa');

      await act(async () => result.current.submit(submitEvent()));

      expect(result.current.error).toBe('Press Enter to add "wa" as a new category, or pick one of the suggestions');
      expect(request).not.toHaveBeenCalledWith('documents', expect.anything());
      expect(result.current.categoryQuery).toBe('wa');
    });

    it('asks for a category when there is none, chosen or typed', async () => {
      const { result } = await fillForm([], '   ');

      await act(async () => result.current.submit(submitEvent()));

      expect(result.current.error).toBe('Add at least one category');
      expect(request).not.toHaveBeenCalledWith('documents', expect.anything());
    });
  });
});
