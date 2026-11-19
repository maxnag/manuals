import { act, render, screen, waitFor } from '@testing-library/react';
import { type PDFDocumentProxy, type PDFPageProxy, RenderingCancelledException, TextLayer } from 'pdfjs-dist';

import { PDFPage } from './p-d-f-page';

jest.mock('pdfjs-dist', () => {
  /**
   * Text layer of pdf.js reduced to what the page uses
   */
  class MockTextLayer {
    constructor(readonly options: { readonly container: HTMLElement }) {
      mockTextLayers.push(this);
    }

    render(): Promise<void> {
      return Promise.resolve();
    }

    cancel(): void {
      mockCancelledTextLayers.push(this);
    }
  }

  /**
   * Error pdf.js throws for a render cancelled by the page itself
   */
  class MockRenderingCancelledException extends Error {}

  return { TextLayer: MockTextLayer, RenderingCancelledException: MockRenderingCancelledException };
});

const mockTextLayers: unknown[] = [];
const mockCancelledTextLayers: unknown[] = [];

/**
 * IntersectionObservers the pages created, to move a page near the screen and away from it
 */
const observers: { callback: IntersectionObserverCallback; options?: IntersectionObserverInit }[] = [];

/**
 * Moves every observed page near the screen or away from it
 */
const setNear = (isIntersecting: boolean): void => {
  act(() => {
    for (const { callback } of observers) {
      callback([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
    }
  });
};

/**
 * Page of a document: 100 × 200 points at zoom 1, drawn by a render task the test settles
 */
interface IFakePage {
  readonly proxy: PDFPageProxy;
  readonly render: jest.Mock;
  readonly cleanup: jest.Mock;
  readonly cancel: jest.Mock;
}

/**
 * Fake page; its render settles with the given outcome
 */
const fakePage = (outcome: Promise<void> = Promise.resolve()): IFakePage => {
  const cancel = jest.fn();
  const render = jest.fn(() => ({ promise: outcome, cancel }));
  const cleanup = jest.fn();
  const proxy = {
    getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 200 * scale, scale }),
    render,
    cleanup,
    streamTextContent: () => ({})
  } as unknown as PDFPageProxy;

  return { proxy, render, cleanup, cancel };
};

/**
 * Document whose every page is the given one
 */
const documentOf = (page: IFakePage): PDFDocumentProxy =>
  ({ getPage: jest.fn(() => Promise.resolve(page.proxy)) }) as unknown as PDFDocumentProxy;

/**
 * Renders page 3 of the document at zoom 2, sized like A4 until it is read
 */
const renderPage = (pdf: PDFDocumentProxy, scale = 2): ReturnType<typeof render> =>
  render(<PDFPage pdf={pdf} pageNumber={3} scale={scale} estimatedSize={{ width: 595, height: 842 }} ref={null} />);

describe('PDFPage (unit)', () => {
  beforeAll(() => {
    Object.assign(globalThis, {
      IntersectionObserver: class {
        constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
          observers.push({ callback, options });
        }

        observe(): void {}

        disconnect(): void {}
      }
    });
  });

  beforeEach(() => {
    observers.length = 0;
    mockTextLayers.length = 0;
    mockCancelledTextLayers.length = 0;
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('has the size of the estimate before it is read, so the pages below keep their place', () => {
    renderPage(documentOf(fakePage()));

    expect(screen.getByRole('region', { name: 'Page 3' })).toHaveStyle({ width: '1190px', height: '1684px' });
  });

  it('watches a screen around the visible part', () => {
    renderPage(documentOf(fakePage()));

    expect(observers[0]?.options).toEqual({ rootMargin: '100% 0px' });
  });

  it('reads and draws nothing while it is far from the screen', () => {
    const pdf = documentOf(fakePage());

    renderPage(pdf);
    setNear(false);

    expect(pdf.getPage).not.toHaveBeenCalled();
  });

  it('near the screen, draws its canvas and text layer at the zoom and takes its real size', async () => {
    const page = fakePage();
    const pdf = documentOf(page);

    renderPage(pdf);
    setNear(true);

    await waitFor(() => expect(mockTextLayers).toHaveLength(1));

    const region = screen.getByRole('region', { name: 'Page 3' });
    const canvas = region.querySelector('canvas');
    const text = region.querySelector<HTMLElement>('.textLayer');

    expect(pdf.getPage).toHaveBeenCalledWith(3);
    expect(region).toHaveStyle({ width: '200px', height: '400px' });
    expect(canvas).toHaveProperty('width', 200);
    expect(canvas).toHaveProperty('height', 400);
    expect(page.render).toHaveBeenCalledWith(expect.objectContaining({ canvas, transform: undefined }));
    expect(text?.style.getPropertyValue('--total-scale-factor')).toBe('2');
    expect(text?.style.getPropertyValue('--scale-round-x')).toBe('1px');
  });

  it('draws at the density of the screen', async () => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 3, configurable: true });
    const page = fakePage();

    renderPage(documentOf(page));
    setNear(true);

    await waitFor(() => expect(mockTextLayers).toHaveLength(1));

    expect(screen.getByRole('region', { name: 'Page 3' }).querySelector('canvas')).toHaveProperty('width', 600);
    expect(page.render).toHaveBeenCalledWith(expect.objectContaining({ transform: [3, 0, 0, 3, 0, 0] }));
  });

  it('lowers the density of a page too large for one canvas, instead of not drawing it', async () => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 3, configurable: true });

    renderPage(documentOf(fakePage()), 20);
    setNear(true);

    await waitFor(() => expect(mockTextLayers).toHaveLength(1));

    const canvas = screen.getByRole('region', { name: 'Page 3' }).querySelector('canvas') as HTMLCanvasElement;

    expect(canvas.width * canvas.height).toBeLessThanOrEqual(16_777_216);
    expect(canvas.width).toBeLessThan(2000 * 3);
  });

  it('releases its canvas when it moves far from the screen', async () => {
    const page = fakePage();

    renderPage(documentOf(page));
    setNear(true);
    await waitFor(() => expect(mockTextLayers).toHaveLength(1));

    const canvas = screen.getByRole('region', { name: 'Page 3' }).querySelector('canvas') as HTMLCanvasElement;

    setNear(false);

    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(screen.getByRole('region', { name: 'Page 3' }).querySelector('canvas')).toBeNull();
    expect(page.cleanup).toHaveBeenCalled();
  });

  it('keeps the old canvas until the new zoom is drawn, then replaces it', async () => {
    let finish = (): void => undefined;
    const slow = new Promise<void>(resolve => (finish = resolve));
    const first = fakePage();
    const pdf = documentOf(first);
    const view = renderPage(pdf);

    setNear(true);
    await waitFor(() => expect(mockTextLayers).toHaveLength(1));

    const old = screen.getByRole('region', { name: 'Page 3' }).querySelector('canvas');
    const second = fakePage(slow);

    jest.mocked(pdf.getPage).mockResolvedValue(second.proxy);
    view.rerender(<PDFPage pdf={pdf} pageNumber={3} scale={3} estimatedSize={{ width: 595, height: 842 }} ref={null} />);
    await waitFor(() => expect(second.render).toHaveBeenCalled());

    expect(screen.getByRole('region', { name: 'Page 3' }).querySelector('canvas')).toBe(old);

    await act(() => Promise.resolve(finish()));

    await waitFor(() => expect(screen.getByRole('region', { name: 'Page 3' }).querySelector('canvas')).not.toBe(old));
    expect(screen.getByRole('region', { name: 'Page 3' }).querySelectorAll('canvas')).toHaveLength(1);
  });

  it('cancels its drawing and text layer when it is removed', async () => {
    const page = fakePage();
    const view = renderPage(documentOf(page));

    setNear(true);
    await waitFor(() => expect(mockTextLayers).toHaveLength(1));
    view.unmount();

    expect(page.cancel).toHaveBeenCalled();
    expect(mockCancelledTextLayers).toHaveLength(1);
    expect(page.cleanup).toHaveBeenCalled();
  });

  it('draws at density 1 when the browser reports none', async () => {
    Object.defineProperty(window, 'devicePixelRatio', { value: 0, configurable: true });
    const page = fakePage();

    renderPage(documentOf(page));
    setNear(true);
    await waitFor(() => expect(mockTextLayers).toHaveLength(1));

    expect(page.render).toHaveBeenCalledWith(expect.objectContaining({ transform: undefined }));
  });

  it('draws nothing when it is removed while its page is being read', async () => {
    let read = (_page: PDFPageProxy): void => undefined;
    const page = fakePage();
    const pdf = { getPage: jest.fn(() => new Promise<PDFPageProxy>(resolve => (read = resolve))) } as unknown as PDFDocumentProxy;
    const view = renderPage(pdf);

    setNear(true);
    await waitFor(() => expect(pdf.getPage).toHaveBeenCalled());
    view.unmount();
    await act(() => Promise.resolve(read(page.proxy)));

    expect(page.render).not.toHaveBeenCalled();
  });

  it('adds no canvas when it is removed while its page is being drawn', async () => {
    let finish = (): void => undefined;
    const page = fakePage(new Promise<void>(resolve => (finish = resolve)));
    const view = renderPage(documentOf(page));

    setNear(true);
    await waitFor(() => expect(page.render).toHaveBeenCalled());

    const region = screen.getByRole('region', { name: 'Page 3' });

    view.unmount();
    await act(() => Promise.resolve(finish()));

    expect(region.querySelector('canvas')).toBeNull();
    expect(mockTextLayers).toHaveLength(0);
  });

  it('warns about a page that fails to draw, and keeps its frame', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();

    renderPage(documentOf(fakePage(Promise.reject(new Error('broken stream')))));
    setNear(true);

    await waitFor(() => expect(warnSpy).toHaveBeenCalledWith('Page 3 could not be drawn: broken stream'));
    expect(screen.getByRole('region', { name: 'Page 3' })).toBeInTheDocument();
  });

  it('says nothing about a drawing it cancelled itself', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation();
    const Cancelled = RenderingCancelledException as unknown as new (message: string) => Error;
    const cancelledByThePage = new Cancelled('cancelled');
    const page = fakePage(Promise.reject(cancelledByThePage));

    renderPage(documentOf(page));
    setNear(true);
    await waitFor(() => expect(page.render).toHaveBeenCalled());
    await act(() => Promise.resolve());

    expect(warnSpy).not.toHaveBeenCalled();
    expect(TextLayer).toBeDefined();
  });
});
