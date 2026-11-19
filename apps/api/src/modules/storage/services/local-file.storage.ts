import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';

import { IByteRange } from '../interfaces/byte-range.interface';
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
   * Stores the content under the key, creating its directory. The content is written to a temporary file next to the
   * target and renamed over it: a rename within one directory is atomic, so a reader of a new version gets either the
   * old file or the new one, never a half-written mix
   *
   * @param {string} key
   * @param {Buffer} content
   *
   * @returns {Promise<void>}
   */
  async put(key: string, content: Buffer): Promise<void> {
    const file = this.resolve(key);
    const temporary = `${file}.${randomUUID()}.tmp`;

    await mkdir(path.dirname(file), { recursive: true });

    try {
      await writeFile(temporary, content);
      await rename(temporary, file);
    } catch (error) {
      await rm(temporary, { force: true });

      throw error;
    }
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
   * Size of the file in bytes; null when there is no such file
   *
   * @param {string} key
   *
   * @throws {Error} If the file cannot be inspected for another reason (permissions, I/O)
   *
   * @returns {Promise<number | null>}
   */
  async size(key: string): Promise<number | null> {
    try {
      const stats = await stat(this.resolve(key));

      return stats.isFile() ? stats.size : null;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }

      throw error;
    }
  }

  /**
   * The file, or one byte range of it, as a stream
   *
   * @param {string} key
   * @param {IByteRange} range
   *
   * @returns {Readable}
   */
  stream(key: string, range?: IByteRange): Readable {
    return createReadStream(this.resolve(key), range && { start: range.start, end: range.end });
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
