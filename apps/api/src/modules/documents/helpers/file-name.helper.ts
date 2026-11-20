import path from 'node:path';

import { DOCUMENT_SOURCE_FILE_MAX_LENGTH } from '@manuals/shared';

import { DOCUMENT_FILE_NAME_MAX_NUMBER } from '../../../constants';

/**
 * Name an upload is stored and cited under: the client-supplied name without any path or control characters
 *
 * @param {string} originalName
 *
 * @returns {string}
 */
export const uploadFileName = (originalName: string): string => {
  const name = path
    .basename(originalName.replaceAll('\\', '/'))
    .replaceAll(/\p{Cc}/gu, '')
    .trim();

  return (name || 'manual.pdf').slice(-DOCUMENT_SOURCE_FILE_MAX_LENGTH);
};

/**
 * A file name split into the part before its extension and the extension with its dot
 *
 * @param {string} name
 *
 * @returns {{ stem: string, extension: string }}
 */
const splitFileName = (name: string): { stem: string; extension: string } => {
  const extension = path.extname(name);

  return { stem: name.slice(0, name.length - extension.length), extension };
};

/**
 * The name with a copy number before its extension, as file managers name copies: "manual.pdf", 2 → "manual (2).pdf".
 * Number 0 is the name itself. The stem is shortened so the result stays within DOCUMENT_SOURCE_FILE_MAX_LENGTH
 *
 * @param {string} name
 * @param {number} number
 *
 * @returns {string}
 */
export const numberedFileName = (name: string, number: number): string => {
  if (number === 0) {
    return name;
  }

  const { stem, extension } = splitFileName(name);
  const suffix = ` (${number})`;

  return `${stem.slice(0, Math.max(0, DOCUMENT_SOURCE_FILE_MAX_LENGTH - extension.length - suffix.length))}${suffix}${extension}`;
};

/**
 * Start shared by every numbered name of the file, however much numberedFileName shortens its stem: the names that
 * may be taken are looked up by it
 *
 * @param {string} name
 *
 * @returns {string}
 */
export const fileNamePrefix = (name: string): string => {
  const { stem, extension } = splitFileName(name);

  return stem.slice(0, Math.max(0, DOCUMENT_SOURCE_FILE_MAX_LENGTH - extension.length - ` (${DOCUMENT_FILE_NAME_MAX_NUMBER})`.length));
};

/**
 * The name itself when it is free, otherwise its first free numbered name
 *
 * @param {string} name
 * @param {ReadonlySet<string>} taken Names of the workspace's documents that start with fileNamePrefix(name)
 *
 * @returns {string | null} Null when every number up to DOCUMENT_FILE_NAME_MAX_NUMBER is taken
 */
export const freeFileName = (name: string, taken: ReadonlySet<string>): string | null => {
  for (let number = 0; number <= DOCUMENT_FILE_NAME_MAX_NUMBER; number++) {
    const candidate = numberedFileName(name, number);

    if (!taken.has(candidate)) {
      return candidate;
    }
  }

  return null;
};
