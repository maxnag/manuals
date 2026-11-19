'use client';

import { type ReactNode, type SubmitEvent, useState } from 'react';

import { PDF_ZOOM_MAX, PDF_ZOOM_MIN, PDF_ZOOM_STEP } from '../constants';

/**
 * Everything but digits, dropped from the typed page number
 */
const NON_DIGITS = /\D/g;

/**
 * Props of the viewer toolbar
 */
interface IPDFToolbarProps {
  /**
   * Way back to where the manual was opened from, at the start of the toolbar, so it is at hand on any page
   *
   * @var {ReactNode}
   */
  readonly back: ReactNode;

  /**
   * Page in view
   *
   * @var {number}
   */
  readonly page: number;

  /**
   * Pages of the document; 0 while it is opening, when only the way back is shown
   *
   * @var {number}
   */
  readonly pageCount: number;

  /**
   * Zoom relative to the fit width; 1 is the fit width
   *
   * @var {number}
   */
  readonly zoom: number;

  /**
   * Scrolls to a page; the viewer clamps it to the document
   *
   * @var {(page: number) => void}
   */
  readonly onGoTo: (page: number) => void;

  /**
   * Sets the zoom
   *
   * @var {(zoom: number) => void}
   */
  readonly onZoom: (zoom: number) => void;
}

/**
 * Classes of a toolbar button: a 40 px square for a finger, 32 px on a phone held sideways, where the toolbar would
 * otherwise take a third of the screen
 */
const BUTTON =
  'inline-flex size-10 shrink-0 items-center justify-center rounded text-lg text-zinc-700 hover:bg-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent short:size-8 dark:text-zinc-300 dark:hover:bg-zinc-800';

/**
 * Toolbar of the viewer, sticky at the top: the way back, previous and next page, the page number to type (Enter
 * jumps), zoom out and in, and back to the fit width. It is there from the start, so the way back works while the file
 * opens or when it fails to. On a phone it spans the screen edge to edge, and the words "Page" and "Fit width" are left
 * out to fit 360 px
 *
 * @param {IPDFToolbarProps} props
 *
 * @returns {ReactNode}
 */
export const PDFToolbar = ({ back, page, pageCount, zoom, onGoTo, onZoom }: IPDFToolbarProps): ReactNode => {
  const [draft, setDraft] = useState<string | null>(null);

  const submit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();

    if (draft !== null && Number.isInteger(+draft)) {
      onGoTo(+draft);
    }

    setDraft(null);
  };

  const zoomBy = (factor: number): void => onZoom(Math.min(PDF_ZOOM_MAX, Math.max(PDF_ZOOM_MIN, zoom * factor)));

  return (
    <div className="sticky top-0 z-10 -mx-4 flex items-center gap-1 border-y border-zinc-200 bg-white/95 px-2 py-1 backdrop-blur short:py-0 sm:mx-0 sm:rounded-lg sm:border dark:border-zinc-800 dark:bg-zinc-900/95">
      {back}
      {pageCount > 0 && (
        <>
          <span aria-hidden="true" className="mx-0.5 h-6 w-px shrink-0 bg-zinc-200 dark:bg-zinc-700" />
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onGoTo(page - 1)} className={BUTTON}>
            ‹
          </button>
          <form onSubmit={submit} className="flex items-center gap-1.5 text-sm">
            <label htmlFor="pdf-page" className="hidden text-zinc-500 sm:inline">
              Page
            </label>
            <input
              id="pdf-page"
              inputMode="numeric"
              enterKeyHint="go"
              aria-label="Page number"
              value={draft ?? String(page)}
              onFocus={event => {
                setDraft(String(page));
                event.currentTarget.select();
              }}
              onChange={event => setDraft(event.target.value.replace(NON_DIGITS, ''))}
              onBlur={() => setDraft(null)}
              className="h-8 w-12 rounded border border-zinc-300 bg-white text-center tabular-nums dark:border-zinc-700 dark:bg-zinc-950"
            />
            <span className="whitespace-nowrap text-zinc-500 tabular-nums">/ {pageCount}</span>
          </form>
          <button type="button" aria-label="Next page" disabled={page >= pageCount} onClick={() => onGoTo(page + 1)} className={BUTTON}>
            ›
          </button>

          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              aria-label="Zoom out"
              disabled={zoom <= PDF_ZOOM_MIN}
              onClick={() => zoomBy(1 / PDF_ZOOM_STEP)}
              className={BUTTON}>
              −
            </button>
            <span className="hidden w-12 text-center text-sm text-zinc-500 tabular-nums sm:inline">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              aria-label="Zoom in"
              disabled={zoom >= PDF_ZOOM_MAX}
              onClick={() => zoomBy(PDF_ZOOM_STEP)}
              className={BUTTON}>
              +
            </button>
            <button
              type="button"
              disabled={zoom === 1}
              onClick={() => onZoom(1)}
              className="hidden h-8 rounded px-2 text-sm text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent sm:inline-flex sm:items-center dark:text-zinc-400 dark:hover:bg-zinc-800">
              Fit width
            </button>
          </div>
        </>
      )}
    </div>
  );
};
