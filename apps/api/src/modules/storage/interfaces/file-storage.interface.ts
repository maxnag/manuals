/**
 * Storage of uploaded files by key ("<workspaceId>/<documentId>.pdf"). Code depends only on this interface:
 * a new backend (S3, Google Cloud Storage) is a new adapter selected by STORAGE_DRIVER
 */
export interface IFileStorage {
  /**
   * Stores the content under the key, replacing what was there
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
   * Removes the content; a missing key is not an error
   *
   * @param {string} key
   *
   * @returns {Promise<void>}
   */
  delete(key: string): Promise<void>;
}
