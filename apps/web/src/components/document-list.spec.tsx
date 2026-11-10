import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { DocumentList } from './document-list';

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
  category: 'oven',
  languages: ['uk', 'en'],
  status: DocumentStatusEnum.READY,
  error: null,
  page_count: 24,
  chunk_count: 57,
  created_at: '2026-11-10T10:00:00.000Z',
  updated_at: '2026-11-10T10:01:00.000Z',
  ...overrides
});

describe('DocumentList (unit)', () => {
  it('shows title, state, file, category, languages, pages and chunks', () => {
    render(<DocumentList documents={[doc()]} onDelete={jest.fn()} />);

    expect(screen.getByText('Fictio KO60')).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('oven.pdf')).toBeInTheDocument();
    expect(screen.getByText('oven')).toBeInTheDocument();
    expect(screen.getByTitle('Ukrainian')).toBeInTheDocument();
    expect(screen.getByText('24 pages')).toBeInTheDocument();
    expect(screen.getByText('57 chunks')).toBeInTheDocument();
  });

  it('falls back to the file name without a title and hides what is not known yet', () => {
    render(
      <DocumentList
        documents={[doc({ title: null, page_count: null, chunk_count: 0, status: DocumentStatusEnum.PENDING })]}
        onDelete={jest.fn()}
      />
    );

    expect(screen.getAllByText('oven.pdf')).toHaveLength(2);
    expect(screen.queryByText(/pages/)).not.toBeInTheDocument();
    expect(screen.queryByText(/chunks/)).not.toBeInTheDocument();
  });

  it('shows why processing failed', () => {
    render(<DocumentList documents={[doc({ status: DocumentStatusEnum.FAILED, error: 'No text layer' })]} onDelete={jest.fn()} />);

    expect(screen.getByText('No text layer')).toBeInTheDocument();
  });

  it.each([DocumentStatusEnum.PENDING, DocumentStatusEnum.PROCESSING])('cannot delete a %s document', status => {
    render(<DocumentList documents={[doc({ status })]} onDelete={jest.fn()} />);

    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
  });

  it('deletes in two steps', async () => {
    const onDelete = jest.fn().mockResolvedValue(undefined);

    render(<DocumentList documents={[doc()]} onDelete={onDelete} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onDelete).toHaveBeenCalledWith('d1');
  });

  it('cancels the delete', async () => {
    const onDelete = jest.fn();

    render(<DocumentList documents={[doc()]} onDelete={onDelete} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  it('shows why the delete failed and lets the user try again', async () => {
    const onDelete = jest.fn().mockRejectedValue(new Error('The document is being processed'));

    render(<DocumentList documents={[doc()]} onDelete={onDelete} />);
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('The document is being processed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
  });
});
