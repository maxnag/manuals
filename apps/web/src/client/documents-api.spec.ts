import { deleteDocument, listDocuments, readDocument, updateDocument, uploadDocument } from './documents-api';
import { request } from './request';
import { RequestError } from './request-error';

jest.mock('./request');

/**
 * Form data of the n-th upload sent to the API
 *
 * @param {number} index
 *
 * @returns {FormData}
 */
const sentFormData = (index = 0): FormData => jest.mocked(request).mock.calls[index]?.[1]?.body as FormData;

const FILE = new File(['%PDF-1.7'], 'oven.pdf', { type: 'application/pdf' });

describe('documents-api (unit)', () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it('listDocuments reads the list with a plain GET', async () => {
    jest.mocked(request).mockResolvedValue([]);

    await expect(listDocuments()).resolves.toEqual([]);
    expect(request).toHaveBeenCalledWith('documents');
  });

  it('readDocument reads one manual by id', async () => {
    jest.mocked(request).mockResolvedValue({ id: 'd1' });

    await expect(readDocument('d1')).resolves.toEqual({ id: 'd1' });
    expect(request).toHaveBeenCalledWith('documents/d1');
  });

  it('readDocument passes a 404 on', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(404, 'Document not found'));

    await expect(readDocument('d1')).rejects.toEqual(expect.objectContaining({ status: 404 }));
  });

  describe('uploadDocument', () => {
    it('posts the file and every filled field as multipart form data', async () => {
      const accepted = { id: 'd1' };

      jest.mocked(request).mockResolvedValue(accepted);

      await expect(uploadDocument(FILE, { categories: ['oven'], title: 'Fictio KO60', languages: 'uk,en' })).resolves.toEqual(accepted);
      expect(request).toHaveBeenCalledWith('documents', expect.objectContaining({ method: 'POST' }));
      expect((sentFormData().get('file') as File).name).toBe('oven.pdf');
      expect(sentFormData().getAll('categories')).toEqual(['oven']);
      expect(sentFormData().get('title')).toBe('Fictio KO60');
      expect(sentFormData().get('languages')).toBe('uk,en');
    });

    it('leaves out empty and missing optional fields, so the API applies its defaults', async () => {
      jest.mocked(request).mockResolvedValue({ id: 'd1' });

      await uploadDocument(FILE, { categories: ['oven'], title: '', languages: '' });
      await uploadDocument(FILE, { categories: ['oven'] });

      for (const index of [0, 1]) {
        expect(sentFormData(index).has('title')).toBe(false);
        expect(sentFormData(index).has('languages')).toBe(false);
        expect(sentFormData(index).getAll('categories')).toEqual(['oven']);
      }
    });

    it('sends every category as its own field, in order', async () => {
      jest.mocked(request).mockResolvedValue({ id: 'd1' });

      await uploadDocument(FILE, { categories: ['oven', 'kitchen'] });

      expect(sentFormData().getAll('categories')).toEqual(['oven', 'kitchen']);
    });

    it('does not set a content type: the browser adds the multipart boundary', async () => {
      jest.mocked(request).mockResolvedValue({ id: 'd1' });

      await uploadDocument(FILE, { categories: ['oven'] });

      expect(jest.mocked(request).mock.calls[0]?.[1]).not.toHaveProperty('headers');
    });
  });

  it('updateDocument sends the new categories as JSON with PATCH and gives the manual back', async () => {
    jest.mocked(request).mockResolvedValue({ id: 'd1', categories: ['Kitchen', 'oven'] });

    await expect(updateDocument('d1', { categories: ['kitchen', 'oven'] })).resolves.toEqual({ id: 'd1', categories: ['Kitchen', 'oven'] });
    expect(request).toHaveBeenCalledWith('documents/d1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: '{"categories":["kitchen","oven"]}'
    });
  });

  it('deleteDocument sends DELETE to the document', async () => {
    jest.mocked(request).mockResolvedValue(undefined);

    await expect(deleteDocument('d1')).resolves.toBeUndefined();
    expect(request).toHaveBeenCalledWith('documents/d1', { method: 'DELETE' });
  });

  it('passes a refusal on', async () => {
    jest.mocked(request).mockRejectedValue(new RequestError(409, 'The document is still processing'));

    await expect(deleteDocument('d1')).rejects.toThrow('The document is still processing');
  });
});
