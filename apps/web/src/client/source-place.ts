import type { ISource } from '@manuals/shared';

/**
 * Where in the manual a fragment is: the page for PDFs, the section for formats without pages
 *
 * @param {ISource} source
 *
 * @returns {string}
 */
export const sourcePlace = (source: ISource): string => (source.page === null ? (source.section ?? '') : `p. ${source.page}`);
