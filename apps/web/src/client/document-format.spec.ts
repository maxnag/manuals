import { DocumentFormatEnum } from '@manuals/shared';

import { documentFormat } from './document-format';

describe('documentFormat (unit)', () => {
  it.each([
    ['oven.pdf', DocumentFormatEnum.PDF],
    ['Інструкція (v2).PDF', DocumentFormatEnum.PDF],
    ['a.b.c.pdf', DocumentFormatEnum.PDF],
    ['hob.md', DocumentFormatEnum.MARKDOWN],
    ['hob.markdown', DocumentFormatEnum.MARKDOWN]
  ])('shows %s as %s', (fileName, expected) => {
    expect(documentFormat(fileName)).toBe(expected);
  });

  it.each(['manual.docx', 'manual', 'pdf', '.pdf.zip', 'oven.pdf.'])('knows no viewer for %s', fileName => {
    expect(documentFormat(fileName)).toBeNull();
  });
});
