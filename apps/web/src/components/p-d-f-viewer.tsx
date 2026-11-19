'use client';

import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { type ReactNode, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';

import { openPDFDocument } from '../client/pdf-document';
import { RequestError } from '../client/request-error';
import { PDF_CURRENT_PAGE_LINE, PDF_PAGE_MAX_WIDTH_PX } from '../constants';
import type { IDocumentViewerProps } from '../interfaces/document-viewer.interface';
import type { IPageSize } from '../interfaces/pdf-viewer.interface';
import { PDFPage } from './p-d-f-page';
import { PDFToolbar } from './p-d-f-toolbar';

/**
 * An opened document with the size of its first page
 */
interface IOpenedDocument {
  /**
   * The document
   *
   * @var {PDFDocumentProxy}
   */
  readonly pdf: PDFDocumentProxy;

  /**
   * Size of the first page at zoom 1: the fit width is computed from it, and every page is assumed to have it until read
   *
   * @var {IPageSize}
   */
  readonly firstPage: IPageSize;
}

/**
 * What a failure to open the file means to the reader
 *
 * @param {Error} error
 *
 * @returns {string}
 */
const failureMessage = (error: Error): string => {
  if (error instanceof RequestError && error.status === 404) {
    return 'The original file of this manual is not available.';
  }

  return `The manual could not be opened: ${error.message}`;
};

/**
 * Whether the reader asked the system for less motion: jumps between pages are then instant, not smooth
 *
 * @returns {boolean}
 */
const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * PDF viewer on pdf.js: every page in one scrolling column, drawn when near the screen. The fit width comes from the
 * width of the viewer (a ResizeObserver), not of the window, so turning a phone or resizing a window redraws the pages
 * at the new width; a zoom change and a resize keep the same page in view. Its place is a page; a section is ignored
 *
 * @param {IDocumentViewerProps} props
 *
 * @returns {ReactNode}
 */
export const PDFViewer = ({ document, place, back, onPlaceChange }: IDocumentViewerProps): ReactNode => {
  const documentId = document.id;
  const initialPage = place.page ?? 1;
  const columnRef = useRef<HTMLDivElement>(null);
  const pageElements = useRef<(HTMLDivElement | null)[]>([]);
  const currentPageRef = useRef(initialPage);
  const [opened, setOpened] = useState<IOpenedDocument | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const pageCount = opened?.pdf.numPages ?? 0;
  const scale = opened && width > 0 ? (Math.min(width, PDF_PAGE_MAX_WIDTH_PX) / opened.firstPage.width) * zoom : 0;
  const reportPage = useEffectEvent((page: number) => onPlaceChange({ page, section: null }));

  useEffect(() => {
    const abortController = new AbortController();
    let task: PDFDocumentLoadingTask | null = null;
    let cancelled = false;

    const fail = (error: Error): void => {
      if (!cancelled) {
        setFailure(error);
      }
    };

    const open = async (): Promise<void> => {
      try {
        task = await openPDFDocument(documentId, abortController.signal, fail);

        if (cancelled) {
          await task.destroy();

          return;
        }

        const pdf = await task.promise;
        const { width: firstWidth, height: firstHeight } = (await pdf.getPage(1)).getViewport({ scale: 1 });

        if (!cancelled) {
          currentPageRef.current = Math.min(currentPageRef.current, pdf.numPages);
          setCurrentPage(currentPageRef.current);
          setOpened({ pdf, firstPage: { width: firstWidth, height: firstHeight } });
        }
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)));
      }
    };

    void open();

    return () => {
      cancelled = true;
      abortController.abort();
      void task?.destroy();
    };
  }, [documentId, attempt]);

  useEffect(() => {
    const column = columnRef.current;

    if (!column) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => setWidth(entry ? Math.floor(entry.contentRect.width) : 0));

    observer.observe(column);

    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (scale > 0 && currentPageRef.current > 1) {
      pageElements.current[currentPageRef.current - 1]?.scrollIntoView({ block: 'start' });
    }
  }, [scale]);

  useEffect(() => {
    if (pageCount === 0) {
      return;
    }

    let frame = 0;

    const track = (): void => {
      frame = 0;

      const line = window.innerHeight * PDF_CURRENT_PAGE_LINE;
      let low = 0;
      let high = pageCount - 1;

      while (low < high) {
        const middle = Math.ceil((low + high) / 2);

        if ((pageElements.current[middle]?.getBoundingClientRect().top ?? 0) <= line) {
          low = middle;
        } else {
          high = middle - 1;
        }
      }

      if (currentPageRef.current !== low + 1) {
        currentPageRef.current = low + 1;
        setCurrentPage(low + 1);
        reportPage(low + 1);
      }
    };

    const onScroll = (): void => {
      frame ||= requestAnimationFrame(track);
    };

    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [pageCount]);

  const goTo = (page: number): void => {
    const target = Math.min(Math.max(page, 1), pageCount);

    pageElements.current[target - 1]?.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
  };

  const retry = (): void => {
    setFailure(null);
    setOpened(null);
    setAttempt(current => current + 1);
  };

  return (
    <div className="space-y-3">
      <PDFToolbar back={back} page={currentPage} pageCount={pageCount} zoom={zoom} onGoTo={goTo} onZoom={setZoom} />

      {failure && (
        <div className="flex flex-wrap items-center gap-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span>{failureMessage(failure)}</span>
          {!(failure instanceof RequestError && failure.status === 404) && (
            <button type="button" onClick={retry} className="underline">
              Retry
            </button>
          )}
        </div>
      )}

      {!opened && !failure && <p className="text-sm text-zinc-500 motion-safe:animate-pulse">Opening the manual…</p>}

      <div ref={columnRef} className="overflow-x-auto">
        {opened && scale > 0 && (
          <div className="mx-auto flex w-max min-w-full flex-col items-center gap-3 pb-6">
            {Array.from({ length: pageCount }, (_, index) => (
              <PDFPage
                key={index}
                ref={element => {
                  pageElements.current[index] = element;
                }}
                pdf={opened.pdf}
                pageNumber={index + 1}
                scale={scale}
                estimatedSize={opened.firstPage}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
