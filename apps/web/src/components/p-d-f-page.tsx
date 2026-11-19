'use client';

import { type PDFDocumentProxy, type PDFPageProxy, type RenderTask, RenderingCancelledException, TextLayer } from 'pdfjs-dist';
import { type ReactNode, type Ref, useEffect, useRef, useState } from 'react';

import { PDF_MAX_CANVAS_PIXELS, PDF_RENDER_MARGIN } from '../constants';
import type { IPageSize } from '../interfaces/pdf-viewer.interface';

/**
 * Props of one page of the viewer
 */
interface IPDFPageProps {
  /**
   * Open document
   *
   * @var {PDFDocumentProxy}
   */
  readonly pdf: PDFDocumentProxy;

  /**
   * Page number, from 1
   *
   * @var {number}
   */
  readonly pageNumber: number;

  /**
   * Zoom: CSS pixels per PDF point
   *
   * @var {number}
   */
  readonly scale: number;

  /**
   * Size the page is assumed to have until it is read: the size of the first page. Most manuals have one page size, so
   * the place of every page is right before any of them is drawn, and a jump to page 14 lands on page 14
   *
   * @var {IPageSize}
   */
  readonly estimatedSize: IPageSize;

  /**
   * The page element, for the viewer to scroll to and to tell the current page
   *
   * @var {Ref<HTMLDivElement>}
   */
  readonly ref: Ref<HTMLDivElement>;
}

/**
 * Density of the canvas of a page: the screen density (3 on many phones), lowered when the canvas would be larger
 * than a browser draws
 *
 * @param {number} width CSS pixels
 * @param {number} height CSS pixels
 *
 * @returns {number}
 */
const canvasDensity = (width: number, height: number): number =>
  Math.min(window.devicePixelRatio || 1, Math.sqrt(PDF_MAX_CANVAS_PIXELS / (width * height)));

/**
 * Releases the canvases of a page element: a canvas keeps its pixel memory until its size is zeroed, even when removed
 *
 * @param {HTMLElement} element
 *
 * @returns {void}
 */
const releaseCanvases = (element: HTMLElement): void => {
  element.querySelectorAll('canvas').forEach(canvas => {
    canvas.width = 0;
    canvas.height = 0;
  });
  element.replaceChildren();
};

/**
 * One page of a PDF: a frame of the right size at once, drawn only near the screen (PDF_RENDER_MARGIN) and released
 * when scrolled far away, so a 300-page manual does not fill the memory of a phone. A new zoom is drawn on a new canvas
 * that replaces the old one when ready, so the page does not flash blank. The text layer above the canvas makes the
 * text selectable and copyable
 *
 * @param {IPDFPageProps} props
 *
 * @returns {ReactNode}
 */
export const PDFPage = ({ pdf, pageNumber, scale, estimatedSize, ref }: IPDFPageProps): ReactNode => {
  const frameRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [size, setSize] = useState<IPageSize | null>(null);
  const shown = size ?? estimatedSize;

  useEffect(() => {
    const frame = frameRef.current;

    if (!frame) {
      return;
    }

    const observer = new IntersectionObserver(entries => setNear(entries.some(entry => entry.isIntersecting)), {
      rootMargin: PDF_RENDER_MARGIN
    });

    observer.observe(frame);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const frame = frameRef.current;

    if (!frame) {
      return;
    }

    if (!near) {
      releaseCanvases(frame);

      return;
    }

    let cancelled = false;
    let page: PDFPageProxy | null = null;
    let renderTask: RenderTask | null = null;
    let textLayer: TextLayer | null = null;

    const draw = async (): Promise<void> => {
      try {
        page = await pdf.getPage(pageNumber);

        if (cancelled) {
          return;
        }

        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale });
        const density = canvasDensity(viewport.width, viewport.height);
        const canvas = document.createElement('canvas');
        const text = document.createElement('div');

        setSize({ width: natural.width, height: natural.height });
        canvas.width = Math.floor(viewport.width * density);
        canvas.height = Math.floor(viewport.height * density);
        canvas.className = 'absolute inset-0 size-full';
        renderTask = page.render({ canvas, viewport, transform: density === 1 ? undefined : [density, 0, 0, density, 0, 0] });
        await renderTask.promise;

        if (cancelled) {
          return;
        }

        releaseCanvases(frame);
        text.className = 'textLayer';
        text.style.setProperty('--total-scale-factor', String(viewport.scale));
        text.style.setProperty('--scale-round-x', '1px');
        text.style.setProperty('--scale-round-y', '1px');
        frame.append(canvas, text);
        textLayer = new TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport });
        await textLayer.render();
      } catch (error) {
        if (!cancelled && !(error instanceof RenderingCancelledException)) {
          console.warn(`Page ${pageNumber} could not be drawn: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    };

    void draw();

    return () => {
      cancelled = true;
      renderTask?.cancel();
      textLayer?.cancel();
      page?.cleanup();
    };
  }, [near, pdf, pageNumber, scale]);

  return (
    <div
      ref={ref}
      data-page={pageNumber}
      aria-label={`Page ${pageNumber}`}
      role="region"
      className="relative shrink-0 scroll-mt-16 bg-white shadow-sm ring-1 ring-zinc-200 dark:ring-zinc-800"
      style={{ width: Math.floor(shown.width * scale), height: Math.floor(shown.height * scale) }}>
      <div ref={frameRef} className="absolute inset-0" />
    </div>
  );
};
