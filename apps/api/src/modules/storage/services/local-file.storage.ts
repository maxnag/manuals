import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { IFileStorage } from '../interfaces/file-storage.interface';

/**
 * Files in a directory of the API host
 */
export class LocalFileStorage implements IFileStorage {
  /**
   * @param {string} root Absolute directory the keys are resolved in
   */
  constructor(private readonly root: string) {}

  /**
   * Stores the content under the key, creating its directory
   *
   * @param {string} key
   * @param {Buffer} content
   *
   * @returns {Promise<void>}
   */
  async put(key: string, content: Buffer): Promise<void> {
    const file = this.resolve(key);

    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content);
  }

  /**
   * Content stored under the key
   *
   * @param {string} key
   *
   * @throws {Error} If the file does not exist
   *
   * @returns {Promise<Buffer>}
   */
  read(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  /**
   * Removes the file; a missing file is not an error
   *
   * @param {string} key
   *
   * @returns {Promise<void>}
   */
  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  /**
   * Path of the key inside the root
   *
   * @param {string} key
   *
   * @throws {Error} If the key points outside the root ("../")
   *
   * @returns {string}
   */
  private resolve(key: string): string {
    const file = path.resolve(this.root, key);

    if (!file.startsWith(this.root + path.sep)) {
      throw new Error(`Storage key escapes the storage root: ${key}`);
    }

    return file;
  }
}
