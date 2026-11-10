import { DOCUMENT_UPLOAD_MAX_BYTES } from '@manuals/shared';

import { validateUploadFile } from './upload-validation';

/**
 * A file of the given name, size and type
 *
 * @param {string} name
 * @param {number} size
 * @param {string} type
 *
 * @returns {File}
 */
const fileOf = (name: string, size: number, type: string): File => {
  const file = new File(['%PDF-1.7'], name, { type });

  Object.defineProperty(file, 'size', { value: size });

  return file;
};

describe('validateUploadFile (unit)', () => {
  it.each([
    ['a PDF by its type', 'manual', 'application/pdf'],
    ['a PDF by its extension when the browser gives no type', 'OVEN.PDF', ''],
    ['a PDF by its extension whatever the type says', 'oven.pdf', 'application/octet-stream']
  ])('accepts %s', (_name, name, type) => {
    expect(validateUploadFile(fileOf(name, 10, type))).toBeNull();
  });

  it('refuses a file that is not a PDF', () => {
    expect(validateUploadFile(fileOf('notes.txt', 10, 'text/plain'))).toBe('Only PDF files can be uploaded');
  });

  it('accepts exactly the size limit and refuses a byte more', () => {
    expect(validateUploadFile(fileOf('max.pdf', DOCUMENT_UPLOAD_MAX_BYTES, 'application/pdf'))).toBeNull();
    expect(validateUploadFile(fileOf('big.pdf', DOCUMENT_UPLOAD_MAX_BYTES + 1, 'application/pdf'))).toBe('The file is larger than 50 MB');
  });
});
