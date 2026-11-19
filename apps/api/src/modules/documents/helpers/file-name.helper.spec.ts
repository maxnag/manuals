import { DOCUMENT_SOURCE_FILE_MAX_LENGTH } from '@manuals/shared';

import { uploadFileName } from './file-name.helper';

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
