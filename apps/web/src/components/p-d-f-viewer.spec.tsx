import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import type { Ref } from 'react';

import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { openPDFDocument } from '../client/pdf-document';
import { RequestError } from '../client/request-error';
import { PDFViewer } from './p-d-f-viewer';

jest.mock('../client/pdf-document', () => ({ openPDFDocument: jest.fn() }));

jest.mock('./p-d-f-page', () => ({
  PDFPage: ({ pageNumber, scale, ref }: { pageNumber: number; scale: number; ref: Ref<HTMLDivElement> }) => (
    <div ref={ref} data-testid={`page-${pageNumber}`} data-scale={scale} />
  )
}));

const DOCUMENT: IDocument = {
  id: 'd1',
  source_file: 'oven.pdf',
  title: null,
  categories: ['oven'],
  appliance: null,
  languages: ['en'],
  status: DocumentStatusEnum.READY,
  error: null,
  page_count: 3,
  chunk_count: 9,
  created_at: '2026-11-19T10:00:00.000Z',
  updated_at: '2026-11-19T10:00:00.000Z'
};

/**
 * Callbacks of the ResizeObservers the viewer created
 */
const resizeCallbacks: ResizeObserverCallback[] = [];

/**
 * Animation frames the viewer asked for, run by flushFrames()
 */
const frames: FrameRequestCallback[] = [];

/**
 * Elements scrollIntoView was called on, with its options
 */
const scrolls: [string | null, ScrollIntoViewOptions | undefined][] = [];

/**
 * Whether the system asks for less motion
 */
let reducedMotion = false;

/**
 * Gives the viewer its width, as a ResizeObserver would
 */
const resize = (width: number): void => {
  act(() => {
    for (const callback of resizeCallbacks) {
      callback([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver);
    }
  });
};

/**
 * Runs the animation frames the viewer asked for
 */
const flushFrames = (): void => {
  act(() => {
    for (const frame of frames.splice(0)) {
      frame(0);
    }
  });
};

/**
 * Document of three pages 400 × 800 points; the loading task records its destruction
 */
const openedTask = (numPages = 3): { task: PDFDocumentLoadingTask; destroy: jest.Mock } => {
  const destroy = jest.fn(() => Promise.resolve());
  const pdf = {
    numPages,
    getPage: () => Promise.resolve({ getViewport: () => ({ width: 400, height: 800 }) })
  } as unknown as PDFDocumentProxy;

  return { task: { promise: Promise.resolve(pdf), destroy } as unknown as PDFDocumentLoadingTask, destroy };
};

/**
 * Renders the viewer of the document at a page
 */
const renderViewer = (page: number | null = null, onPlaceChange = jest.fn()): ReturnType<typeof render> =>
  render(<PDFViewer document={DOCUMENT} place={{ page, section: null }} back={<a href="#back">Back</a>} onPlaceChange={onPlaceChange} />);

/**
 * Puts the top of every page at the given offset from the top of the screen
 */
const placePages = (tops: number[]): void => {
  tops.forEach((top, index) => {
    jest.spyOn(screen.getByTestId(`page-${index + 1}`), 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
  });
};

describe('PDFViewer (unit)', () => {
  beforeAll(() => {
    Object.assign(globalThis, {
      ResizeObserver: class {
        constructor(callback: ResizeObserverCallback) {
          resizeCallbacks.push(callback);
        }

        observe(): void {}

        disconnect(): void {}
      }
    });
    Object.assign(window, { matchMedia: (query: string) => ({ matches: query.includes('reduce') && reducedMotion }) });
    Element.prototype.scrollIntoView = function (this: Element, options?: boolean | ScrollIntoViewOptions) {
      scrolls.push([this.getAttribute('data-testid'), typeof options === 'object' ? options : undefined]);
    };
  });

  beforeEach(() => {
    resizeCallbacks.length = 0;
    frames.length = 0;
    scrolls.length = 0;
    reducedMotion = false;
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => frames.push(callback));
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation();
    Object.defineProperty(window, 'innerHeight', { value: 1000, configurable: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.mocked(openPDFDocument).mockReset();
  });

  it('shows the way back and "Opening the manual…" while the file opens', () => {
    jest.mocked(openPDFDocument).mockReturnValue(new Promise(() => undefined));
    renderViewer();

    expect(screen.getByRole('link', { name: 'Back' })).toBeInTheDocument();
    expect(screen.getByText('Opening the manual…')).toBeInTheDocument();
  });

  it('opens the file of the document and shows every page at the fit width of the viewer', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer();
    resize(400);

    expect(await screen.findByTestId('page-3')).toHaveAttribute('data-scale', '1');
    expect(openPDFDocument).toHaveBeenCalledWith('d1', expect.any(AbortSignal), expect.any(Function));
    expect(screen.getByText('/ 3')).toBeInTheDocument();
    expect(screen.queryByText('Opening the manual…')).not.toBeInTheDocument();
  });

  it('shows no page before it knows its width', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer();

    expect(await screen.findByText('/ 3')).toBeInTheDocument();
    expect(screen.queryByTestId('page-1')).not.toBeInTheDocument();
  });

  it('never makes a page wider than 820 px at the fit width', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer();
    resize(2000);

    expect(await screen.findByTestId('page-1')).toHaveAttribute('data-scale', String(820 / 400));
  });

  it('opens at the requested page', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer(2);
    resize(400);

    await screen.findByTestId('page-2');

    expect(scrolls).toEqual([['page-2', { block: 'start' }]]);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2');
  });

  it('stays at the top for the first page', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer(1);
    resize(400);

    await screen.findByTestId('page-1');

    expect(scrolls).toEqual([]);
  });

  it('opens a page past the end at the last page', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer(40);
    resize(400);

    await screen.findByTestId('page-3');

    expect(scrolls).toEqual([['page-3', { block: 'start' }]]);
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('3');
  });

  it('tells the page in view once it reaches the upper part of the screen, and only when it changes', async () => {
    const onPlaceChange = jest.fn();

    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer(null, onPlaceChange);
    resize(400);
    await screen.findByTestId('page-3');

    placePages([-900, 250, 1100]);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    flushFrames();

    expect(frames).toHaveLength(0);
    expect(onPlaceChange).toHaveBeenCalledWith({ page: 2, section: null });
    expect(screen.getByRole('textbox', { name: 'Page number' })).toHaveValue('2');

    placePages([-900, 310, 1100]);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
    flushFrames();

    expect(onPlaceChange).toHaveBeenCalledTimes(2);
    expect(onPlaceChange).toHaveBeenLastCalledWith({ page: 1, section: null });
  });

  it('zooms and keeps the same page in view', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer(2);
    resize(400);
    await screen.findByTestId('page-2');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Zoom in' }));

    expect(screen.getByTestId('page-2')).toHaveAttribute('data-scale', '1.25');
    expect(scrolls).toEqual([
      ['page-2', { block: 'start' }],
      ['page-2', { block: 'start' }]
    ]);
  });

  it('scrolls smoothly to the next page, instantly when the system asks for less motion', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer(1);
    resize(400);
    await screen.findByTestId('page-1');
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    reducedMotion = true;
    await user.click(screen.getByRole('button', { name: 'Next page' }));

    expect(scrolls).toEqual([
      ['page-2', { block: 'start', behavior: 'smooth' }],
      ['page-2', { block: 'start', behavior: 'instant' }]
    ]);
  });

  it('says the file is not available for a manual without a stored file, and offers no retry', async () => {
    jest.mocked(openPDFDocument).mockRejectedValue(new RequestError(404, 'Document not found'));
    renderViewer();

    expect(await screen.findByText('The original file of this manual is not available.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('offers a retry for another failure, and opens the file on it', async () => {
    jest.mocked(openPDFDocument).mockRejectedValueOnce(new RequestError(502, 'The API is unavailable'));
    jest.mocked(openPDFDocument).mockResolvedValueOnce(openedTask().task);
    renderViewer();
    resize(400);

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Retry' }));

    expect(await screen.findByTestId('page-1')).toBeInTheDocument();
    expect(screen.queryByText(/could not be opened/)).not.toBeInTheDocument();
  });

  it('shows the failure of a later part, keeping the pages it has', async () => {
    jest.mocked(openPDFDocument).mockResolvedValue(openedTask().task);
    renderViewer();
    resize(400);
    await screen.findByTestId('page-1');

    const onFailure = jest.mocked(openPDFDocument).mock.calls[0]?.[2];

    act(() => onFailure?.(new RequestError(409, 'The manual was replaced while it was open')));

    expect(screen.getByText('The manual could not be opened: The manual was replaced while it was open')).toBeInTheDocument();
    expect(screen.getByTestId('page-1')).toBeInTheDocument();
  });

  it('gives a failure that is not an Error a message', async () => {
    jest.mocked(openPDFDocument).mockRejectedValue('network down');
    renderViewer();

    expect(await screen.findByText('The manual could not be opened: network down')).toBeInTheDocument();
  });

  it('closes the document and cancels its requests when it is left', async () => {
    const { task, destroy } = openedTask();

    jest.mocked(openPDFDocument).mockResolvedValue(task);
    const view = renderViewer();

    await screen.findByText('/ 3');
    view.unmount();

    expect(destroy).toHaveBeenCalled();
    expect(jest.mocked(openPDFDocument).mock.calls[0]?.[1].aborted).toBe(true);
  });

  it('closes a document that opens after the viewer was left', async () => {
    let open = (_task: PDFDocumentLoadingTask): void => undefined;
    const { task, destroy } = openedTask();

    jest.mocked(openPDFDocument).mockReturnValue(new Promise(resolve => (open = resolve)));
    const view = renderViewer();

    view.unmount();
    await act(() => Promise.resolve(open(task)));

    await waitFor(() => expect(destroy).toHaveBeenCalled());
  });
});
