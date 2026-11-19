import type { ISource } from '@manuals/shared';

import type { IDocumentPlace } from '../interfaces/document-viewer.interface';

/**
 * First page of a citation place: "p. 14", "p. 41–42", "S. 7"; the number after the file name is enough
 */
const CITED_PAGE = /(\d+)/;

/**
 * What a citation of an answer points to: the manual and the place to open it at
 */
export interface ICitationTarget {
  /**
   * Fragment of the context the citation names
   *
   * @var {ISource}
   */
  readonly source: ISource;

  /**
   * Place the citation names: its page, or the section of the fragment for a format without pages
   *
   * @var {IDocumentPlace}
   */
  readonly place: IDocumentPlace;
}

/**
 * Manual and place a citation of the form "file, p. N" or "file, section" points to, or null when no fragment of the
 * context has that file. The longest matching file name wins, so "oven.pdf" does not catch "oven.pdf.backup.pdf"; of
 * several fragments of the file, the one on the cited page, since two manuals may share a file name
 *
 * @param {string} citation Text inside the brackets
 * @param {ISource[]} sources Fragments of the context
 *
 * @returns {ICitationTarget | null}
 */
export const citationTarget = (citation: string, sources: readonly ISource[]): ICitationTarget | null => {
  const named = sources.filter(source => citation.startsWith(source.source_file));
  const longest = Math.max(...named.map(source => source.source_file.length));
  const ofFile = named.filter(source => source.source_file.length === longest);
  const digits = CITED_PAGE.exec(citation.slice(longest))?.[1];
  const page = digits === undefined ? null : +digits;
  const source = ofFile.find(candidate => candidate.page === page) ?? ofFile[0];

  if (source === undefined) {
    return null;
  }

  if (source.page === null) {
    return { source, place: { page: null, section: source.section } };
  }

  return { source, place: { page: page ?? source.page, section: null } };
};
