/**
 * Inclusive byte range of a stored file, as an HTTP Range request asks for it
 */
export interface IByteRange {
  /**
   * Offset of the first byte
   *
   * @var {number}
   */
  readonly start: number;

  /**
   * Offset of the last byte, inclusive
   *
   * @var {number}
   */
  readonly end: number;
}
