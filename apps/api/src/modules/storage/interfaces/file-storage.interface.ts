import type { Readable } from 'node:stream';

import { IByteRange } from './byte-range.interface';

/**
 * Storage of uploaded files by key ("<workspaceId>/<documentId>.pdf"). Code depends only on this interface:
 * a new backend (S3, Google Cloud Storage) is a new adapter selected by STORAGE_DRIVER
 */
export interface IFileStorage {
  /**
   * Stores the content under the key, replacing what was there; a reader never sees a half-written file
   *
   * @param {string} key
   * @param {Buffer} content
   *
   * @returns {Promise<void>}
   */
  put(key: string, content: Buffer): Promise<void>;

  /**
   * Content stored under the key
   *
   * @param {string} key
   *
   * @throws {Error} If nothing is stored under the key
   *
   * @returns {Promise<Buffer>}
   */
  read(key: string): Promise<Buffer>;

  /**
   * Size of the content in bytes; null when nothing is stored under the key
   *
   * @param {string} key
   *
   * @returns {Promise<number | null>}
   */
  size(key: string): Promise<number | null>;

  /**
   * Content as a stream, whole or one byte range of it, without reading it into memory; a missing key is reported
   * by the stream's "error" event
   *
   * @param {string} key
   * @param {IByteRange} range Bytes to read; the whole content when omitted
   *
   * @returns {Readable}
   */
  stream(key: string, range?: IByteRange): Readable;

  /**
   * Removes the content; a missing key is not an error
   *
   * @param {string} key
   *
   * @returns {Promise<void>}
   */
  delete(key: string): Promise<void>;
}
