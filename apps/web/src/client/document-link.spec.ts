import { documentDownloadPath, documentFileRoute, documentPlacePath, requestedPlace } from './document-link';

const ID = '3f2b8c1e-0000-4000-8000-000000000000';

describe('document-link (unit)', () => {
  describe('documentPlacePath', () => {
    it.each([
      ['the start of a manual', null, false, `/documents/${ID}`],
      ['a page', { page: 14, section: null }, false, `/documents/${ID}?page=14`],
      ['a page opened from the chat', { page: 14, section: null }, true, `/documents/${ID}?page=14&from=chat`],
      ['the start opened from the chat', null, true, `/documents/${ID}?from=chat`],
      ['a section of a format without pages', { page: null, section: 'Child lock' }, false, `/documents/${ID}?section=Child+lock`],
      ['a page when the place has a section as well', { page: 3, section: 'Use' }, false, `/documents/${ID}?page=3`],
      ['no place at all', { page: null, section: null }, false, `/documents/${ID}`]
    ])('links %s', (_case, place, fromChat, expected) => {
      expect(documentPlacePath(ID, place, fromChat)).toBe(expected);
    });

    it('encodes a section so it cannot add query parameters', () => {
      expect(documentPlacePath(ID, { page: null, section: 'a&from=evil #x' }, false)).toBe(`/documents/${ID}?section=a%26from%3Devil+%23x`);
    });
  });

  it('routes the file of a manual through the BFF, and its download with download=1', () => {
    expect(documentFileRoute(ID)).toBe(`documents/${ID}/file`);
    expect(documentDownloadPath(ID)).toBe(`/api/documents/${ID}/file?download=1`);
  });

  describe('requestedPlace', () => {
    it.each([
      ['page=14', { page: 14, section: null }],
      ['page=1', { page: 1, section: null }],
      ['section=Child%20lock', { page: null, section: 'Child lock' }],
      ['page=2&section=Use', { page: 2, section: 'Use' }],
      ['', { page: null, section: null }],
      ['page=0', { page: null, section: null }],
      ['page=-3', { page: null, section: null }],
      ['page=2.5', { page: null, section: null }],
      ['page=abc', { page: null, section: null }],
      ['page=', { page: null, section: null }],
      ['section=%20%20', { page: null, section: null }]
    ])('reads ?%s', (query, expected) => {
      expect(requestedPlace(new URLSearchParams(query))).toEqual(expected);
    });
  });
});
