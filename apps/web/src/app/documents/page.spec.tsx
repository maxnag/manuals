import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';

import { DocumentStatusEnum, type IDocument, type IProviderSettingsResponse } from '@manuals/shared';

import { request } from '../../client/request';
import { RequestError } from '../../client/request-error';
import DocumentsPage from './page';

jest.mock('../../client/request');
jest.mock('../../constants', () => ({ ...jest.requireActual<object>('../../constants'), DOCUMENTS_POLL_INTERVAL_MS: 20 }));

/**
 * Document with overrides
 *
 * @param {Partial<IDocument>} overrides
 *
 * @returns {IDocument}
 */
const doc = (overrides: Partial<IDocument> = {}): IDocument => ({
  id: 'd1',
  source_file: 'oven.pdf',
  title: 'Fictio KO60',
  categories: ['oven'],
  appliance: null,
  languages: ['en'],
  status: DocumentStatusEnum.READY,
  error: null,
  page_count: 24,
  chunk_count: 57,
  created_at: '2026-11-10T10:00:00.000Z',
  updated_at: '2026-11-10T10:00:00.000Z',
  ...overrides
});

/**
 * Fake API behind the mocked request(): the list is what the test sets, an upload answers with the given document;
 * both are reset before every test
 */
const api = {
  documents: [] as IDocument[],
  uploaded: doc(),
  settings: { providers: [], server_fallback: true } as IProviderSettingsResponse
};

/**
 * Settings of a server that lends its providers: no key is required, so nothing is locked
 */
const SETTINGS: IProviderSettingsResponse = { providers: [], server_fallback: true };

/**
 * Renders the page with its own SWR cache, so tests do not share data
 *
 * @returns {ReturnType<typeof render>}
 */
const renderPage = (): ReturnType<typeof render> =>
  render(<DocumentsPage />, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>
    )
  });

/**
 * Chooses a PDF, fills the category and uploads
 *
 * @param {HTMLElement} container
 *
 * @returns {Promise<void>}
 */
const upload = async (container: HTMLElement): Promise<void> => {
  await userEvent.upload(
    container.querySelector('input[type="file"]') as HTMLInputElement,
    new File(['%PDF'], 'hob.pdf', { type: 'application/pdf' })
  );
  await userEvent.type(screen.getByLabelText(/Categories/), 'hob');
  await userEvent.click(screen.getByRole('button', { name: 'Upload' }));
};

/**
 * How many times the list was read
 *
 * @returns {number}
 */
const listReads = (): number => jest.mocked(request).mock.calls.filter(([path, init]) => path === 'documents' && !init).length;

describe('DocumentsPage (unit)', () => {
  beforeEach(() => {
    api.documents = [];
    api.settings = SETTINGS;
    api.uploaded = doc({ id: 'new', source_file: 'hob.pdf', title: null, categories: ['hob'], status: DocumentStatusEnum.PENDING });
    jest.mocked(request).mockImplementation((path: string, init?: RequestInit) => {
      if (path === 'settings/providers') {
        return Promise.resolve(api.settings);
      }

      if (path === 'documents' && init?.method === 'POST') {
        api.documents = [api.uploaded, ...api.documents];

        return Promise.resolve(api.uploaded);
      }

      if (init?.method === 'DELETE') {
        api.documents = api.documents.filter(document => `documents/${document.id}` !== path);

        return Promise.resolve(undefined);
      }

      return Promise.resolve(api.documents);
    });
  });

  afterEach(() => {
    jest.resetAllMocks();
  });

  it('locks the upload and says why when a key is required and none is stored', async () => {
    api.settings = { providers: [], server_fallback: false };
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Add your API key to upload manuals');
    expect(screen.getByRole('link', { name: 'Open settings' })).toHaveAttribute('href', '/settings');
    expect(screen.getByLabelText(/Categories/)).toBeDisabled();
  });

  it('says there are no manuals yet', async () => {
    renderPage();

    expect(await screen.findByText(/No manuals yet/)).toBeInTheDocument();
  });

  it('lists the manuals and suggests their categories in the form', async () => {
    api.documents = [doc(), doc({ id: 'd2', title: 'Hob', categories: ['hob'] })];
    const { container } = renderPage();

    expect(await screen.findByText('Fictio KO60')).toBeInTheDocument();
    expect([...container.querySelectorAll('datalist option')].map(option => option.getAttribute('value'))).toEqual(['hob', 'oven']);
  });

  it('shows why the list could not be loaded and retries', async () => {
    jest.mocked(request).mockRejectedValueOnce(new RequestError(502, 'The API is unavailable'));
    api.documents = [doc()];
    renderPage();

    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Fictio KO60')).toBeInTheDocument();
    expect(screen.queryByText('The API is unavailable')).not.toBeInTheDocument();
  });

  it('locks the form while the upload is processing, then resets it once the manual is ready', async () => {
    const { container } = renderPage();

    await screen.findByText(/No manuals yet/);
    await upload(container);

    expect(await screen.findByText(/Wait until “hob.pdf” is processed/)).toBeInTheDocument();
    expect(screen.getByRole('group')).toBeDisabled();

    api.documents = [{ ...api.uploaded, status: DocumentStatusEnum.PROCESSING }];
    await screen.findByText('Processing…');
    api.documents = [{ ...api.uploaded, status: DocumentStatusEnum.READY }];

    await waitFor(() => expect(screen.getByRole('group')).toBeEnabled());
    expect(screen.getByLabelText(/Categories/)).toHaveValue('');
    expect(screen.getByText(/Drop a PDF manual here/)).toBeInTheDocument();
  });

  it('keeps the fields for a retry when processing fails', async () => {
    const { container } = renderPage();

    await screen.findByText(/No manuals yet/);
    await upload(container);
    api.documents = [{ ...api.uploaded, status: DocumentStatusEnum.FAILED, error: 'No text layer' }];

    expect(await screen.findByText('No text layer')).toBeInTheDocument();
    expect(screen.getByRole('group')).toBeEnabled();
    expect(screen.getByLabelText(/Categories/)).toHaveValue('hob');
  });

  it('resets the form at once when the API returns a manual that is already ready', async () => {
    api.uploaded = { ...api.uploaded, status: DocumentStatusEnum.READY };
    const { container } = renderPage();

    await screen.findByText(/No manuals yet/);
    await upload(container);

    await waitFor(() => expect(screen.getByLabelText(/Categories/)).toHaveValue(''));
  });

  it('polls only while something is in progress', async () => {
    api.documents = [doc({ status: DocumentStatusEnum.PROCESSING })];
    renderPage();

    await screen.findByText('Processing…');
    await waitFor(() => expect(listReads()).toBeGreaterThanOrEqual(3));
    api.documents = [doc()];
    await screen.findByText('Ready');
    const readsWhenReady = listReads();

    await new Promise(resolve => setTimeout(resolve, 100));

    expect(listReads()).toBe(readsWhenReady);
  });

  it('removes a deleted manual from the list', async () => {
    api.documents = [doc(), doc({ id: 'd2', title: 'Hob', categories: ['hob'] })];
    renderPage();

    const row = (await screen.findByText('Hob')).closest('li') as HTMLElement;

    await userEvent.click(within(row).getByRole('button', { name: 'Delete' }));
    await userEvent.click(within(row).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(screen.queryByText('Hob')).not.toBeInTheDocument());
    expect(request).toHaveBeenCalledWith('documents/d2', { method: 'DELETE' });
    expect(screen.getByText('Fictio KO60')).toBeInTheDocument();
  });
});
