import { documentStorageKey } from './storage-key.helper';

const WORKSPACE_ID = '7b1f0c1e-3c55-4c43-9c43-2d5a8f1e9a10';
const DOCUMENT_ID = '2c4e6a8b-0d1f-4a3c-9e5b-7d9f1b3d5f70';

describe('documentStorageKey (unit)', () => {
  it('puts the file of a document in the directory of its workspace, as a PDF by default', () => {
    expect(documentStorageKey(WORKSPACE_ID, DOCUMENT_ID)).toBe(`${WORKSPACE_ID}/${DOCUMENT_ID}.pdf`);
  });

  it('names the file with the extension of another format', () => {
    expect(documentStorageKey(WORKSPACE_ID, DOCUMENT_ID, '.md')).toBe(`${WORKSPACE_ID}/${DOCUMENT_ID}.md`);
  });

  it('gives two workspaces different keys for the same document id', () => {
    expect(documentStorageKey(WORKSPACE_ID, DOCUMENT_ID)).not.toBe(documentStorageKey(DOCUMENT_ID, DOCUMENT_ID));
  });
});
