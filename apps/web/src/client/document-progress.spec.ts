import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

import { isDocumentInProgress } from './document-progress';

/**
 * Document in the given status
 *
 * @param {DocumentStatusEnum} status
 *
 * @returns {IDocument}
 */
const documentIn = (status: DocumentStatusEnum): IDocument => ({
  id: 'd1',
  source_file: 'oven.pdf',
  title: null,
  categories: ['oven'],
  appliance: null,
  languages: [],
  status,
  error: null,
  page_count: null,
  chunk_count: 0,
  created_at: '2026-11-10T10:00:00.000Z',
  updated_at: '2026-11-10T10:00:00.000Z'
});

describe('isDocumentInProgress (unit)', () => {
  it.each([
    [DocumentStatusEnum.PENDING, true],
    [DocumentStatusEnum.PROCESSING, true],
    [DocumentStatusEnum.READY, false],
    [DocumentStatusEnum.FAILED, false]
  ])('%s → %s', (status, expected) => {
    expect(isDocumentInProgress(documentIn(status))).toBe(expected);
  });

  it('knows every status', () => {
    expect(Object.values(DocumentStatusEnum)).toHaveLength(4);
  });
});
