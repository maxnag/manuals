import type { IByteRange } from '../../storage/interfaces/byte-range.interface';

/**
 * A single byte range: "bytes=0-1023", "bytes=1024-" (to the end) or "bytes=-500" (the last 500 bytes)
 */
const SINGLE_BYTE_RANGE = /^bytes=(\d*)-(\d*)$/;

/**
 * Weak validator prefix of an entity tag: W/"…" matches "…" for If-None-Match
 */
const WEAK_ETAG_PREFIX = /^W\//;

/**
 * Characters a quoted filename parameter cannot carry as is: anything outside printable ASCII, quotes and backslashes
 */
const UNSAFE_FILENAME_CHARACTERS = /[^\x20-\x7e]|["\\]/g;

/**
 * Characters encodeURIComponent leaves that RFC 5987 attr-char does not allow
 */
const RFC_5987_RESERVED = /['()*]/g;

/**
 * Byte range of a Range header against a file of this size. Anything the API does not serve as a range gives null,
 * and the whole file is sent with 200, as RFC 9110 allows: no header, another unit, several ranges, a malformed value.
 * A range that starts at or past the end of the file is returned as is: isRangeSatisfiable() tells the caller to
 * answer 416
 *
 * @param {string | undefined} header
 * @param {number} size
 *
 * @returns {IByteRange | null}
 */
export const parseByteRange = (header: string | undefined, size: number): IByteRange | null => {
  const match = header === undefined ? null : SINGLE_BYTE_RANGE.exec(header.trim());

  if (match === null) {
    return null;
  }

  const [, first = '', last = ''] = match;

  if (first === '') {
    if (last === '') {
      return null;
    }

    const suffix = +last;

    return suffix === 0 ? { start: size, end: size - 1 } : { start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = +first;

  if (last !== '' && +last < start) {
    return null;
  }

  return { start, end: last === '' ? size - 1 : Math.min(+last, size - 1) };
};

/**
 * Whether the range has at least one byte of the file; otherwise the answer is 416
 *
 * @param {IByteRange} range
 * @param {number} size
 *
 * @returns {boolean}
 */
export const isRangeSatisfiable = (range: IByteRange, size: number): boolean => range.start < size && range.start <= range.end;

/**
 * Whether an If-None-Match header names the current entity tag: then the client's copy is current and the answer is 304.
 * The comparison is weak, as RFC 9110 defines it for If-None-Match: W/"x" matches "x"
 *
 * @param {string | undefined} header
 * @param {string} etag Quoted entity tag of the current file
 *
 * @returns {boolean}
 */
export const matchesETag = (header: string | undefined, etag: string): boolean =>
  header !== undefined &&
  header.split(',').some(candidate => {
    const tag = candidate.trim();

    return tag === '*' || tag.replace(WEAK_ETAG_PREFIX, '') === etag;
  });

/**
 * Whether a range may be served under an If-Range header: only while the file is the one the client has part of.
 * The comparison is strong, and a date never matches: the API sends no Last-Modified. Without the header a range is
 * always served
 *
 * @param {string | undefined} header
 * @param {string} etag Quoted entity tag of the current file
 *
 * @returns {boolean}
 */
export const allowsRange = (header: string | undefined, etag: string): boolean => header === undefined || header.trim() === etag;

/**
 * Content-Disposition of a document file: shown in the browser or saved as a download, under the name the user uploaded.
 * The name goes twice: an ASCII fallback in filename and the exact UTF-8 name in filename* (RFC 6266, RFC 5987),
 * percent-encoded, so no character of a user's file name can break or extend the header
 *
 * @param {string} fileName
 * @param {boolean} download
 *
 * @returns {string}
 */
export const contentDisposition = (fileName: string, download: boolean): string => {
  const fallback = fileName.replace(UNSAFE_FILENAME_CHARACTERS, '_');
  const encoded = encodeURIComponent(fileName).replace(
    RFC_5987_RESERVED,
    character => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );

  return `${download ? 'attachment' : 'inline'}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
};
