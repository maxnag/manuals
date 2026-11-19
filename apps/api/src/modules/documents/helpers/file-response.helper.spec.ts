import { allowsRange, contentDisposition, isRangeSatisfiable, matchesETag, parseByteRange } from './file-response.helper';

const SIZE = 1000;
const ETAG = '"3f9a"';

describe('file-response helper (unit)', () => {
  describe('parseByteRange', () => {
    it.each([
      ['a closed range', 'bytes=0-99', { start: 0, end: 99 }],
      ['an open range to the end', 'bytes=900-', { start: 900, end: 999 }],
      ['a suffix of the last bytes', 'bytes=-50', { start: 950, end: 999 }],
      ['a suffix longer than the file, clamped to the whole file', 'bytes=-5000', { start: 0, end: 999 }],
      ['an end past the file, clamped to the last byte', 'bytes=990-5000', { start: 990, end: 999 }],
      ['one byte', 'bytes=10-10', { start: 10, end: 10 }],
      ['surrounding whitespace', '  bytes=0-1  ', { start: 0, end: 1 }]
    ])('reads %s', (_case, header, expected) => {
      expect(parseByteRange(header, SIZE)).toEqual(expected);
    });

    it.each([
      ['no header', undefined],
      ['another unit', 'items=0-9'],
      ['several ranges', 'bytes=0-9,20-29'],
      ['a range without numbers', 'bytes=-'],
      ['an end before the start', 'bytes=50-10'],
      ['a negative start', 'bytes=-5-10'],
      ['letters', 'bytes=a-b']
    ])('sends the whole file for %s', (_case, header) => {
      expect(parseByteRange(header, SIZE)).toBeNull();
    });

    it('returns a range that starts past the end as is, for the caller to answer 416', () => {
      const range = parseByteRange('bytes=1000-1010', SIZE);

      expect(range).toEqual({ start: 1000, end: 999 });
      expect(isRangeSatisfiable(range!, SIZE)).toBe(false);
    });

    it('turns an empty suffix (bytes=-0) into an unsatisfiable range', () => {
      const range = parseByteRange('bytes=-0', SIZE);

      expect(range).toEqual({ start: 1000, end: 999 });
      expect(isRangeSatisfiable(range!, SIZE)).toBe(false);
    });
  });

  describe('isRangeSatisfiable', () => {
    it.each([
      [{ start: 0, end: 0 }, true],
      [{ start: 999, end: 999 }, true],
      [{ start: 1000, end: 1000 }, false],
      [{ start: 5, end: 4 }, false]
    ])('%o of a 1000-byte file → %s', (range, expected) => {
      expect(isRangeSatisfiable(range, SIZE)).toBe(expected);
    });

    it('has nothing to serve from an empty file', () => {
      expect(isRangeSatisfiable({ start: 0, end: 0 }, 0)).toBe(false);
    });
  });

  describe('matchesETag', () => {
    it.each([
      ['the same tag', ETAG, true],
      ['a weak form of the tag (weak comparison)', `W/${ETAG}`, true],
      ['the tag in a list', `"other", ${ETAG}`, true],
      ['any tag', '*', true],
      ['another tag', '"other"', false],
      ['the tag without quotes', '3f9a', false],
      ['no header', undefined, false]
    ])('%s → %s', (_case, header, expected) => {
      expect(matchesETag(header, ETAG)).toBe(expected);
    });
  });

  describe('allowsRange', () => {
    it.each([
      ['no If-Range header', undefined, true],
      ['the current tag', ETAG, true],
      ['the current tag with whitespace', ` ${ETAG} `, true],
      ['an old tag', '"old"', false],
      ['a weak tag: If-Range compares strongly', `W/${ETAG}`, false],
      ['a date: the API sends no Last-Modified', 'Wed, 19 Nov 2026 10:00:00 GMT', false]
    ])('%s → %s', (_case, header, expected) => {
      expect(allowsRange(header, ETAG)).toBe(expected);
    });
  });

  describe('contentDisposition', () => {
    it('shows an ASCII name inline under the same name twice', () => {
      expect(contentDisposition('oven.pdf', false)).toBe(`inline; filename="oven.pdf"; filename*=UTF-8''oven.pdf`);
    });

    it('saves the file as an attachment when a download is asked', () => {
      expect(contentDisposition('oven.pdf', true)).toMatch(/^attachment; /);
    });

    it('gives a non-ASCII name an ASCII fallback and the exact UTF-8 name percent-encoded', () => {
      expect(contentDisposition('Інструкція (v2).pdf', false)).toBe(
        `inline; filename="__________ (v2).pdf"; filename*=UTF-8''%D0%86%D0%BD%D1%81%D1%82%D1%80%D1%83%D0%BA%D1%86%D1%96%D1%8F%20%28v2%29.pdf`
      );
    });

    it('cannot be broken or extended by quotes, backslashes or line breaks in the name', () => {
      const header = contentDisposition('a"; filename="evil.exe\r\nX-Injected: 1\\.pdf', false);

      expect(header).not.toMatch(/[\r\n]/);
      expect(header.match(/"/g)).toHaveLength(2);
      expect(header).toContain(`filename="a_; filename=_evil.exe__X-Injected: 1_.pdf"`);
      expect(header).toContain(`filename*=UTF-8''a%22%3B%20filename%3D%22evil.exe%0D%0AX-Injected%3A%201%5C.pdf`);
    });

    it("percent-encodes the characters RFC 5987 does not allow but encodeURIComponent leaves: ' ( ) *", () => {
      expect(contentDisposition("it's (a)*.pdf", false)).toContain(`filename*=UTF-8''it%27s%20%28a%29%2A.pdf`);
    });
  });
});
