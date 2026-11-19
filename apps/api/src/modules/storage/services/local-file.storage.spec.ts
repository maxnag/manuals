import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';

import { LocalFileStorage } from './local-file.storage';

const KEY = 'workspace/document.pdf';
const CONTENT = Buffer.from('%PDF-1.4\n0123456789');

/**
 * Everything a stream yields
 */
const readAll = async (stream: Readable): Promise<Buffer> => {
  const parts: Buffer[] = [];

  for await (const part of stream) {
    parts.push(part as Buffer);
  }

  return Buffer.concat(parts);
};

describe('LocalFileStorage (unit, temporary directory)', () => {
  let root: string;
  let storage: LocalFileStorage;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'manuals-storage-'));
    storage = new LocalFileStorage(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('should be defined', () => {
    expect(storage).toBeDefined();
  });

  describe('put', () => {
    it('stores the content under the key, creating its directory, and leaves no temporary file', async () => {
      await storage.put(KEY, CONTENT);

      await expect(readFile(path.join(root, KEY))).resolves.toEqual(CONTENT);
      await expect(readdir(path.join(root, 'workspace'))).resolves.toEqual(['document.pdf']);
    });

    it('replaces a stored file with the new version', async () => {
      await storage.put(KEY, Buffer.from('old'));
      await storage.put(KEY, CONTENT);

      await expect(storage.read(KEY)).resolves.toEqual(CONTENT);
    });

    it('removes the temporary file and keeps the error when the rename fails', async () => {
      await mkdir(path.join(root, KEY), { recursive: true });
      await writeFile(path.join(root, KEY, 'inside'), 'a directory is in the way');

      await expect(storage.put(KEY, CONTENT)).rejects.toThrow();
      await expect(readdir(path.join(root, 'workspace'))).resolves.toEqual(['document.pdf']);
    });
  });

  describe('size', () => {
    it('is the size of a stored file in bytes', async () => {
      await storage.put(KEY, CONTENT);

      await expect(storage.size(KEY)).resolves.toBe(CONTENT.length);
    });

    it('is null for a missing file', async () => {
      await expect(storage.size(KEY)).resolves.toBeNull();
    });

    it('is null for a directory', async () => {
      await mkdir(path.join(root, KEY), { recursive: true });

      await expect(storage.size(KEY)).resolves.toBeNull();
    });

    it('lets an error other than a missing file through', async () => {
      await storage.put('workspace/file', CONTENT);

      await expect(storage.size('workspace/file/below')).rejects.toMatchObject({ code: 'ENOTDIR' });
    });
  });

  describe('stream', () => {
    beforeEach(async () => {
      await storage.put(KEY, CONTENT);
    });

    it('streams the whole file without a range', async () => {
      await expect(readAll(storage.stream(KEY))).resolves.toEqual(CONTENT);
    });

    it('streams exactly the bytes of an inclusive range', async () => {
      await expect(readAll(storage.stream(KEY, { start: 9, end: 12 }))).resolves.toEqual(Buffer.from('0123'));
    });

    it('streams one byte for a range of one byte', async () => {
      await expect(readAll(storage.stream(KEY, { start: 0, end: 0 }))).resolves.toEqual(Buffer.from('%'));
    });
  });

  describe('read and delete', () => {
    it('reads what was stored and deletes it; deleting again is not an error', async () => {
      await storage.put(KEY, CONTENT);

      await expect(storage.read(KEY)).resolves.toEqual(CONTENT);
      await storage.delete(KEY);
      await expect(storage.size(KEY)).resolves.toBeNull();
      await expect(storage.delete(KEY)).resolves.toBeUndefined();
    });
  });

  describe('keys outside the root', () => {
    it.each(['../escape.pdf', 'workspace/../../escape.pdf', '/etc/passwd'])('refuses %s', key => {
      expect(() => storage.stream(key)).toThrow('Storage key escapes the storage root');
    });

    it('refuses the root itself', async () => {
      await expect(storage.size('.')).rejects.toThrow('Storage key escapes the storage root');
    });
  });
});
