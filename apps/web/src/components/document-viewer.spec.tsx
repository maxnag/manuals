import { render, screen } from '@testing-library/react';

import { DocumentFormatEnum, DocumentStatusEnum, type IDocument } from '@manuals/shared';

import type { IDocumentViewerProps } from '../interfaces/document-viewer.interface';
import { DocumentViewer } from './document-viewer';

jest.mock('./p-d-f-viewer', () => ({
  PDFViewer: ({ document, place, back }: IDocumentViewerProps) => (
    <div>
      PDF viewer of {document.id} at page {place.page}
      {back}
    </div>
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
  page_count: 12,
  chunk_count: 30,
  created_at: '2026-11-19T10:00:00.000Z',
  updated_at: '2026-11-19T10:00:00.000Z'
};

/**
 * Renders the viewer of a format
 */
const renderViewer = (format: DocumentFormatEnum | null): void => {
  render(
    <DocumentViewer
      format={format}
      document={DOCUMENT}
      place={{ page: 14, section: null }}
      back={<a href="#back">Back</a>}
      onPlaceChange={jest.fn()}
      unsupported={<p>Download it instead</p>}
    />
  );
};

describe('DocumentViewer (unit)', () => {
  it('shows a PDF in the PDF viewer, with the place and the way back', async () => {
    renderViewer(DocumentFormatEnum.PDF);

    expect(await screen.findByText(/PDF viewer of d1 at page 14/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back' })).toBeInTheDocument();
    expect(screen.queryByText('Download it instead')).not.toBeInTheDocument();
  });

  it('offers a format without a viewer for download', () => {
    renderViewer(DocumentFormatEnum.MARKDOWN);

    expect(screen.getByText('Download it instead')).toBeInTheDocument();
  });

  it('offers a file of no known format for download', () => {
    renderViewer(null);

    expect(screen.getByText('Download it instead')).toBeInTheDocument();
  });
});
