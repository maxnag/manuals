import type { ReactNode } from 'react';

import type { IDocument } from '@manuals/shared';

/**
 * Place in a manual, in the units its format cites: a page of a PDF, a section (the nearest heading) of a format
 * without pages; both null for the start of the manual
 */
export interface IDocumentPlace {
  /**
   * Page, from 1; null for a format without pages or for the start
   *
   * @var {number | null}
   */
  readonly page: number | null;

  /**
   * Section heading; null when the place is a page or the start
   *
   * @var {string | null}
   */
  readonly section: string | null;
}

/**
 * Props every viewer of a format takes: the page around it (the address, the way back) is the same for all formats,
 * only the viewer differs
 */
export interface IDocumentViewerProps {
  /**
   * Manual whose original file is shown
   *
   * @var {IDocument}
   */
  readonly document: IDocument;

  /**
   * Place to open at; a viewer reads the unit of its format and ignores the other
   *
   * @var {IDocumentPlace}
   */
  readonly place: IDocumentPlace;

  /**
   * Way back to where the manual was opened from, for the viewer to show where it stays at hand, such as a sticky toolbar
   *
   * @var {ReactNode}
   */
  readonly back: ReactNode;

  /**
   * Told the place in view whenever it changes, to keep it in the address
   *
   * @var {(place: IDocumentPlace) => void}
   */
  readonly onPlaceChange: (place: IDocumentPlace) => void;
}
