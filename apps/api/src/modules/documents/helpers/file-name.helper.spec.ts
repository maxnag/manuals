import { DOCUMENT_SOURCE_FILE_MAX_LENGTH } from '@manuals/shared';

import { DOCUMENT_FILE_NAME_MAX_NUMBER } from '../../../constants';
import { fileNamePrefix, freeFileName, numberedFileName, uploadFileName } from './file-name.helper';

/**
 * A name of exactly the stored limit: a stem of "a" and the extension
 */
const LONGEST_NAME = `${'a'.repeat(DOCUMENT_SOURCE_FILE_MAX_LENGTH - '.pdf'.length)}.pdf`;

describe('uploadFileName (unit)', () => {
  it.each([
    ['a plain name', 'oven.pdf', 'oven.pdf'],
    ['a non-ASCII name', 'Інструкція кавоварки (v2).pdf', 'Інструкція кавоварки (v2).pdf'],
    ['a POSIX path', '/home/user/oven.pdf', 'oven.pdf'],
    ['a Windows path', 'C:\\Users\\me\\oven.pdf', 'oven.pdf'],
    ['a path traversal', '../../etc/oven.pdf', 'oven.pdf'],
    ['control characters, a header injection included', 'ov\u0000en\r\n.pdf', 'oven.pdf'],
    ['surrounding spaces', '  oven.pdf  ', 'oven.pdf']
  ])('keeps the file name of %s', (_case, original, expected) => {
    expect(uploadFileName(original)).toBe(expected);
  });

  it.each(['', '   ', '/', '\u0007'])('names a file without a usable name %p manual.pdf', original => {
    expect(uploadFileName(original)).toBe('manual.pdf');
  });

  it('keeps the end of a name over the limit, so the extension survives', () => {
    const name = `${'a'.repeat(DOCUMENT_SOURCE_FILE_MAX_LENGTH + 10)}.pdf`;
    const kept = uploadFileName(name);

    expect(kept).toHaveLength(DOCUMENT_SOURCE_FILE_MAX_LENGTH);
    expect(kept.endsWith('.pdf')).toBe(true);
  });
});

describe('numberedFileName (unit)', () => {
  it.each([
    ['number 0 is the name itself', 'manual.pdf', 0, 'manual.pdf'],
    ['the number goes before the extension', 'manual.pdf', 2, 'manual (2).pdf'],
    ['only the last extension counts', 'oven.v2.pdf', 1, 'oven.v2 (1).pdf'],
    ['a name without an extension gets the number at the end', 'manual', 1, 'manual (1)'],
    ['a name that already has a number gets another one', 'manual (1).pdf', 1, 'manual (1) (1).pdf'],
    ['a non-ASCII name', 'Інструкція.pdf', 3, 'Інструкція (3).pdf']
  ])('%s', (_case, name, number, expected) => {
    expect(numberedFileName(name, number)).toBe(expected);
  });

  it('shortens the stem of a name at the limit, keeping the number and the extension', () => {
    const numbered = numberedFileName(LONGEST_NAME, 12);

    expect(numbered).toHaveLength(DOCUMENT_SOURCE_FILE_MAX_LENGTH);
    expect(numbered.endsWith('a (12).pdf')).toBe(true);
  });

  it('does not shorten a name that fits with its number', () => {
    const name = `${'a'.repeat(DOCUMENT_SOURCE_FILE_MAX_LENGTH - ' (1).pdf'.length)}.pdf`;

    expect(numberedFileName(name, 1)).toBe(`${'a'.repeat(DOCUMENT_SOURCE_FILE_MAX_LENGTH - ' (1).pdf'.length)} (1).pdf`);
  });
});

describe('fileNamePrefix (unit)', () => {
  it('is the stem of a short name', () => {
    expect(fileNamePrefix('manual.pdf')).toBe('manual');
  });

  it.each([1, 9, 10, DOCUMENT_FILE_NAME_MAX_NUMBER])('starts every numbered name of a name at the limit, number %s included', number => {
    expect(numberedFileName(LONGEST_NAME, number).startsWith(fileNamePrefix(LONGEST_NAME))).toBe(true);
  });

  it('starts the name itself', () => {
    expect(LONGEST_NAME.startsWith(fileNamePrefix(LONGEST_NAME))).toBe(true);
  });
});

describe('freeFileName (unit)', () => {
  it('keeps a name that is free', () => {
    expect(freeFileName('manual.pdf', new Set(['manual (1).pdf', 'oven.pdf']))).toBe('manual.pdf');
  });

  it('numbers a taken name from 1', () => {
    expect(freeFileName('manual.pdf', new Set(['manual.pdf']))).toBe('manual (1).pdf');
  });

  it('takes the first free number, a gap included', () => {
    expect(freeFileName('manual.pdf', new Set(['manual.pdf', 'manual (1).pdf', 'manual (3).pdf']))).toBe('manual (2).pdf');
  });

  it('compares names exactly, so another case is free', () => {
    expect(freeFileName('Manual.pdf', new Set(['manual.pdf']))).toBe('Manual.pdf');
  });

  it(`takes number ${DOCUMENT_FILE_NAME_MAX_NUMBER} when only it is left`, () => {
    const taken = new Set(Array.from({ length: DOCUMENT_FILE_NAME_MAX_NUMBER }, (_, number) => numberedFileName('manual.pdf', number)));

    expect(freeFileName('manual.pdf', taken)).toBe(`manual (${DOCUMENT_FILE_NAME_MAX_NUMBER}).pdf`);
  });

  it(`gives null when every number up to ${DOCUMENT_FILE_NAME_MAX_NUMBER} is taken`, () => {
    const taken = new Set(Array.from({ length: DOCUMENT_FILE_NAME_MAX_NUMBER + 1 }, (_, number) => numberedFileName('manual.pdf', number)));

    expect(freeFileName('manual.pdf', taken)).toBeNull();
  });
});
