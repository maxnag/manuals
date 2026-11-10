import { DocumentStatusEnum, type IDocument } from '@manuals/shared';

/**
 * Whether a document is queued or processing, i.e. still changes on its own
 *
 * @param {IDocument} document
 *
 * @returns {boolean}
 */
export const isDocumentInProgress = (document: IDocument): boolean =>
  document.status === DocumentStatusEnum.PENDING || document.status === DocumentStatusEnum.PROCESSING;
