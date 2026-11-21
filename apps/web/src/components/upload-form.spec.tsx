import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  CHAT_CATEGORY_MAX_LENGTH,
  DOCUMENT_CATEGORIES_MAX,
  DOCUMENT_UPLOAD_MAX_BYTES,
  DocumentStatusEnum,
  type IDocument
} from '@manuals/shared';

import { request } from '../client/request';
import { RequestError } from '../client/request-error';
import { UploadForm } from './upload-form';

jest.mock('../client/request');

const UPLOADED: IDocument = {
  id: 'd1',
  source_file: 'oven.pdf',
  title: null,
  categories: ['oven'],
  appliance: null,
  languages: [],
  status: DocumentStatusEnum.PENDING,
  error: null,
  page_count: null,
  chunk_count: 0,
  created_at: '2026-11-10T10:00:00.000Z',
  updated_at: '2026-11-10T10:00:00.000Z'
};

/**
 * A PDF file of the given size
 *
 * @param {string} name
 * @param {number} size
 * @param {string} type
 *
 * @returns {File}
 */
const pdf = (name = 'oven.pdf', size = 1024, type = 'application/pdf'): File => {
  const file = new File(['%PDF-1.7'], name, { type });

  Object.defineProperty(file, 'size', { value: size });

  return file;
};

/**
 * The hidden file input inside the drop zone
 *
 * @param {HTMLElement} container
 *
 * @returns {HTMLInputElement}
 */
const fileInput = (container: HTMLElement): HTMLInputElement => container.querySelector('input[type="file"]') as HTMLInputElement;

/**
 * Form data the form sent to the API
 *
 * @returns {FormData}
 */
const sentFormData = (): FormData => jest.mocked(request).mock.calls[0]?.[1]?.body as FormData;

describe('UploadForm (unit)', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  describe('file', () => {
    it('shows the chosen PDF with its size', async () => {
      const { container } = render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      await userEvent.upload(fileInput(container), pdf('oven.pdf', 3 * 1024 * 1024));

      expect(screen.getByText('oven.pdf')).toBeInTheDocument();
      expect(screen.getByText('(3.0 MB)')).toBeInTheDocument();
    });

    it('takes a dropped PDF', () => {
      render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      fireEvent.drop(screen.getByText(/Drop a PDF manual here/), { dataTransfer: { files: [pdf('dropped.pdf')] } });

      expect(screen.getByText('dropped.pdf')).toBeInTheDocument();
    });

    it('refuses a file that is not a PDF', async () => {
      const { container } = render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      await userEvent.setup({ applyAccept: false }).upload(fileInput(container), pdf('notes.txt', 10, 'text/plain'));

      expect(screen.getByText('Only PDF files can be uploaded')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Upload' })).toBeDisabled();
    });

    it('accepts a PDF by its extension when the browser gives no type', async () => {
      const { container } = render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      await userEvent.setup({ applyAccept: false }).upload(fileInput(container), pdf('OVEN.PDF', 10, ''));

      expect(screen.getByText('OVEN.PDF')).toBeInTheDocument();
    });

    it('accepts a PDF of exactly the size limit and refuses a byte more', async () => {
      const { container } = render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      await userEvent.upload(fileInput(container), pdf('max.pdf', DOCUMENT_UPLOAD_MAX_BYTES));

      expect(screen.getByText('max.pdf')).toBeInTheDocument();

      await userEvent.upload(fileInput(container), pdf('big.pdf', DOCUMENT_UPLOAD_MAX_BYTES + 1));

      expect(screen.getByText('The file is larger than 50 MB')).toBeInTheDocument();
      expect(screen.queryByText('big.pdf')).not.toBeInTheDocument();
    });
  });

  describe('fields', () => {
    it('requires a category, leaves room for as many as a manual may have and suggests the existing ones', () => {
      const { container } = render(<UploadForm categories={['hob', 'oven']} onUploaded={jest.fn()} processing={undefined} />);

      expect(screen.getByLabelText(/Categories/)).toBeRequired();
      expect(screen.getByLabelText(/Categories/)).toHaveAttribute(
        'maxlength',
        String((CHAT_CATEGORY_MAX_LENGTH + 2) * DOCUMENT_CATEGORIES_MAX)
      );
      expect([...container.querySelectorAll('datalist option')].map(option => option.getAttribute('value'))).toEqual(['hob', 'oven']);
    });

    it('accepts languages only as comma-separated ISO codes, lower-cased while typing', async () => {
      render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);
      const languages = screen.getByLabelText('Languages to keep');

      await userEvent.type(languages, 'UK,EN');

      expect(languages).toHaveValue('uk,en');
      expect(languages).toHaveAttribute('pattern', '[a-z]{2}(,[a-z]{2})*');
    });
  });

  describe('upload', () => {
    it('sends the file with trimmed fields and leaves out the empty ones', async () => {
      const onUploaded = jest.fn();

      jest.mocked(request).mockResolvedValue(UPLOADED);
      const { container } = render(<UploadForm categories={[]} onUploaded={onUploaded} processing={undefined} />);

      await userEvent.upload(fileInput(container), pdf());
      await userEvent.type(screen.getByLabelText(/Categories/), '  oven  ');
      await userEvent.type(screen.getByLabelText('Title'), '   ');
      await userEvent.click(screen.getByRole('button', { name: 'Upload' }));

      expect(request).toHaveBeenCalledWith('documents', expect.objectContaining({ method: 'POST' }));
      expect((sentFormData().get('file') as File).name).toBe('oven.pdf');
      expect(sentFormData().getAll('categories')).toEqual(['oven']);
      expect(sentFormData().has('title')).toBe(false);
      expect(sentFormData().has('languages')).toBe(false);
      expect(onUploaded).toHaveBeenCalledWith(UPLOADED);
    });

    it('sends the categories typed with commas as one field each, empty ones left out', async () => {
      jest.mocked(request).mockResolvedValue(UPLOADED);
      const { container } = render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      await userEvent.upload(fileInput(container), pdf());
      await userEvent.type(screen.getByLabelText(/Categories/), ' oven,kitchen , , Electrolux');
      await userEvent.click(screen.getByRole('button', { name: 'Upload' }));

      expect(sentFormData().getAll('categories')).toEqual(['oven', 'kitchen', 'Electrolux']);
    });

    it('sends the title and the languages when they are filled', async () => {
      jest.mocked(request).mockResolvedValue(UPLOADED);
      const { container } = render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      await userEvent.upload(fileInput(container), pdf());
      await userEvent.type(screen.getByLabelText(/Categories/), 'oven');
      await userEvent.type(screen.getByLabelText('Title'), ' Fictio KO60 ');
      await userEvent.type(screen.getByLabelText('Languages to keep'), 'uk,en');
      await userEvent.click(screen.getByRole('button', { name: 'Upload' }));

      expect(sentFormData().get('title')).toBe('Fictio KO60');
      expect(sentFormData().get('languages')).toBe('uk,en');
    });

    it('keeps the fields after sending: the page resets the form once the manual is ready', async () => {
      jest.mocked(request).mockResolvedValue(UPLOADED);
      const { container } = render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      await userEvent.upload(fileInput(container), pdf());
      await userEvent.type(screen.getByLabelText(/Categories/), 'oven');
      await userEvent.click(screen.getByRole('button', { name: 'Upload' }));

      expect(screen.getByText('oven.pdf')).toBeInTheDocument();
      expect(screen.getByLabelText(/Categories/)).toHaveValue('oven');
    });

    it('shows why the API refused and keeps the fields for a retry', async () => {
      const onUploaded = jest.fn();

      jest.mocked(request).mockRejectedValue(new RequestError(400, 'languages must be comma-separated ISO 639-1 codes'));
      const { container } = render(<UploadForm categories={[]} onUploaded={onUploaded} processing={undefined} />);

      await userEvent.upload(fileInput(container), pdf());
      await userEvent.type(screen.getByLabelText(/Categories/), 'oven');
      await userEvent.click(screen.getByRole('button', { name: 'Upload' }));

      expect(await screen.findByText('languages must be comma-separated ISO 639-1 codes')).toBeInTheDocument();
      expect(onUploaded).not.toHaveBeenCalled();
      expect(screen.getByLabelText(/Categories/)).toHaveValue('oven');
      expect(screen.getByRole('button', { name: 'Upload' })).toBeEnabled();
    });

    it('locks the whole form while the file is being sent', async () => {
      jest.mocked(request).mockReturnValue(new Promise(() => undefined));
      const { container } = render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={undefined} />);

      await userEvent.upload(fileInput(container), pdf());
      await userEvent.type(screen.getByLabelText(/Categories/), 'oven');
      await userEvent.click(screen.getByRole('button', { name: 'Upload' }));

      expect(screen.getByRole('group')).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Uploading…' })).toBeDisabled();
    });
  });

  describe('one manual at a time', () => {
    it('locks the whole form while a manual is processing and names it', () => {
      render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={{ ...UPLOADED, title: 'Fictio KO60' }} />);

      expect(screen.getByRole('group')).toBeDisabled();
      expect(screen.getByLabelText(/Categories/)).toBeDisabled();
      expect(screen.getByText(/Wait until “Fictio KO60” is processed/)).toBeInTheDocument();
    });

    it('names the file when the processing manual has no title', () => {
      render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={UPLOADED} />);

      expect(screen.getByText(/Wait until “oven.pdf” is processed/)).toBeInTheDocument();
    });

    it('ignores a dropped file while locked', () => {
      render(<UploadForm categories={[]} onUploaded={jest.fn()} processing={UPLOADED} />);

      fireEvent.drop(screen.getByText(/Drop a PDF manual here/), { dataTransfer: { files: [pdf('dropped.pdf')] } });

      expect(screen.queryByText('dropped.pdf')).not.toBeInTheDocument();
    });
  });
});
