import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { SWRConfig } from 'swr';

import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { request } from '../../../client/request';
import { RequestError } from '../../../client/request-error';
import type { IDocumentViewerProps } from '../../../interfaces/document-viewer.interface';
import DocumentPage from './page';

jest.mock('../../../client/request');

jest.mock('next/navigation', () => ({ useParams: jest.fn(), useRouter: jest.fn(), useSearchParams: jest.fn() }));

/**
 * Whether the last click on a link was handled by the page (preventDefault), so the browser would not follow it
 */
let mockLastClickPrevented: boolean | null = null;

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, onClick, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      {...rest}
      onClick={event => {
        onClick?.(event);
        mockLastClickPrevented = event.defaultPrevented;
        event.preventDefault();
      }}>
      {children}
    </a>
  )
}));

jest.mock('../../../components/document-viewer', () => ({
  DocumentViewer: ({
    format,
    place,
    back,
    onPlaceChange,
    unsupported
  }: IDocumentViewerProps & { format: string | null; unsupported: ReactNode }) =>
    format === 'pdf' ? (
      <div>
        Viewer at page {String(place.page)}, section {String(place.section)}
        {back}
        <button type="button" onClick={() => onPlaceChange({ page: 7, section: null })}>
          Scroll to page 7
        </button>
      </div>
    ) : (
      unsupported
    )
}));

const ID = '3f2b8c1e-0000-4000-8000-000000000000';

const DOCUMENT: IDocument = {
  id: ID,
  source_file: 'Lirika-coffe-machine-manual.pdf',
  title: 'Lirika',
  categories: ['coffee machine'],
  appliance: null,
  languages: ['en', 'uk'],
  status: DocumentStatusEnum.READY,
  error: null,
  page_count: 56,
  chunk_count: 120,
  created_at: '2026-11-19T10:00:00.000Z',
  updated_at: '2026-11-19T10:00:00.000Z'
};

const router = { back: jest.fn(), push: jest.fn() };

/**
 * Renders the page at /documents/{ID}?{query} with its own SWR cache
 */
const renderPage = (query = ''): void => {
  jest.mocked(useParams).mockReturnValue({ id: ID });
  jest.mocked(useSearchParams).mockReturnValue(new URLSearchParams(query) as unknown as ReturnType<typeof useSearchParams>);
  jest.mocked(useRouter).mockReturnValue(router as unknown as ReturnType<typeof useRouter>);
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <DocumentPage />
    </SWRConfig>
  );
};

describe('DocumentPage (unit)', () => {
  beforeEach(() => {
    mockLastClickPrevented = null;
    jest.mocked(request).mockResolvedValue(DOCUMENT);
    Object.defineProperty(window.history, 'length', { value: 3, configurable: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.mocked(request).mockReset();
    router.back.mockReset();
    router.push.mockReset();
  });

  it('reads the manual and shows what it is, with a download of its file', async () => {
    renderPage('page=14');

    expect(await screen.findByRole('heading', { name: 'Lirika' })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(`documents/${ID}`);
    expect(screen.getByText('Lirika-coffe-machine-manual.pdf')).toBeInTheDocument();
    expect(screen.getByText('coffee machine')).toBeInTheDocument();
    expect(screen.getByTitle('Manual language: Ukrainian')).toBeInTheDocument();
    expect(screen.getByText('56 pages')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute('href', `/api/documents/${ID}/file?download=1`);
  });

  it('names a manual without a title by its file', async () => {
    jest.mocked(request).mockResolvedValue({ ...DOCUMENT, title: null, page_count: null });
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Lirika-coffe-machine-manual.pdf' })).toBeInTheDocument();
    expect(screen.queryByText(/pages$/)).not.toBeInTheDocument();
  });

  it('opens the viewer of the format at the place of the address', async () => {
    renderPage('page=14&from=chat');

    expect(await screen.findByText('Viewer at page 14, section null')).toBeInTheDocument();
  });

  it('keeps the place in view in the address without a navigation, still marked as opened from the chat', async () => {
    const replaceSpy = jest.spyOn(window.history, 'replaceState');

    renderPage('page=14&from=chat');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Scroll to page 7' }));

    expect(replaceSpy).toHaveBeenCalledWith(null, '', `/documents/${ID}?page=7&from=chat`);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('offers a format without a viewer for download, with the way back', async () => {
    jest.mocked(request).mockResolvedValue({ ...DOCUMENT, source_file: 'hob.md' });
    renderPage();

    expect(await screen.findByText('This format cannot be shown here yet; download the file to read it.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to my manuals' })).toBeInTheDocument();
  });

  it.each([
    ['404', new RequestError(404, 'Document not found')],
    ['400 for an id that is not a UUID', new RequestError(400, 'Validation failed (uuid is expected)')]
  ])('says the manual is not found for %s, without hinting whose it is', async (_case, failure) => {
    jest.mocked(request).mockRejectedValue(failure);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Manual not found' })).toBeInTheDocument();
    expect(screen.getByText('It may have been deleted, or the link is wrong.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My manuals' })).toHaveAttribute('href', '/documents');
    expect(screen.queryByText(/Viewer at/)).not.toBeInTheDocument();
  });

  it('shows another failure to read the manual', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(502, 'The API is unavailable'));
    renderPage();

    expect(await screen.findByText('The API is unavailable')).toBeInTheDocument();
  });

  it('says it is opening the manual while it is read', () => {
    jest.mocked(request).mockReturnValue(new Promise(() => undefined));
    renderPage();

    expect(screen.getByText('Opening the manual…')).toBeInTheDocument();
  });

  describe('the way back', () => {
    it('steps back in the history to the chat on a plain click, as the Back of the browser does', async () => {
      renderPage('page=14&from=chat');
      const back = await screen.findByRole('link', { name: 'Back to chat' });

      fireEvent.click(back);

      expect(back).toHaveAttribute('href', '/');
      expect(router.back).toHaveBeenCalled();
      expect(mockLastClickPrevented).toBe(true);
    });

    it.each([
      ['Ctrl', { ctrlKey: true }],
      ['Cmd', { metaKey: true }],
      ['Shift', { shiftKey: true }],
      ['Alt', { altKey: true }],
      ['the middle button', { button: 1 }]
    ])('leaves a click with %s to the browser, so the chat opens in a new tab', async (_case, init) => {
      renderPage('page=14&from=chat');

      fireEvent.click(await screen.findByRole('link', { name: 'Back to chat' }), init);

      expect(router.back).not.toHaveBeenCalled();
      expect(mockLastClickPrevented).toBe(false);
    });

    it('follows the link to the chat when the tab has no history to step back in', async () => {
      Object.defineProperty(window.history, 'length', { value: 1, configurable: true });
      renderPage('page=14&from=chat');

      fireEvent.click(await screen.findByRole('link', { name: 'Back to chat' }));

      expect(router.back).not.toHaveBeenCalled();
      expect(mockLastClickPrevented).toBe(false);
    });

    it('goes to the list of manuals for a manual not opened from the chat', async () => {
      renderPage('page=14');
      const back = await screen.findByRole('link', { name: 'Back to my manuals' });

      fireEvent.click(back);

      expect(back).toHaveAttribute('href', '/documents');
      expect(router.back).not.toHaveBeenCalled();
      expect(mockLastClickPrevented).toBe(false);
    });
  });
});
