'use client';

import dynamic from 'next/dynamic';
import type { ComponentType, ReactNode } from 'react';

import { DocumentFormatEnum } from '@manuals/shared';

import type { IDocumentViewerProps } from '../interfaces/document-viewer.interface';

/**
 * What the page shows while the code of a viewer is being loaded
 *
 * @returns {ReactNode}
 */
const Opening = (): ReactNode => <p className="text-sm text-zinc-500 motion-safe:animate-pulse">Opening the manual…</p>;

/**
 * Viewer of every format, the one place that knows them. Each is loaded in its own chunk when a manual of its format is
 * opened, so the code of one viewer (pdf.js for PDF) never reaches a reader of another format. Every format of the enum
 * has an entry: a new format does not compile until it gets a viewer, or null for "download only". A new viewer is a
 * component taking IDocumentViewerProps and one line here; the page, the address and the links stay as they are
 */
const DOCUMENT_VIEWERS: Readonly<Record<DocumentFormatEnum, ComponentType<IDocumentViewerProps> | null>> = {
  [DocumentFormatEnum.PDF]: dynamic(async () => (await import('./p-d-f-viewer')).PDFViewer, { ssr: false, loading: Opening }),
  [DocumentFormatEnum.MARKDOWN]: null
};

/**
 * Props of the viewer of any format
 */
interface IDocumentViewerOfFormatProps extends IDocumentViewerProps {
  /**
   * Format of the manual; null for a file of no known format
   *
   * @var {DocumentFormatEnum | null}
   */
  readonly format: DocumentFormatEnum | null;

  /**
   * What to show for a format without a viewer
   *
   * @var {ReactNode}
   */
  readonly unsupported: ReactNode;
}

/**
 * The viewer of the format of a manual, or the unsupported content for a format that is only downloaded
 *
 * @param {IDocumentViewerOfFormatProps} props
 *
 * @returns {ReactNode}
 */
export const DocumentViewer = ({ format, unsupported, ...viewerProps }: IDocumentViewerOfFormatProps): ReactNode => {
  const Viewer = format === null ? null : DOCUMENT_VIEWERS[format];

  return Viewer ? <Viewer {...viewerProps} /> : unsupported;
};
