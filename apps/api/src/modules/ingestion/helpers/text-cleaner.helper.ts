import { CLEANER_EDGE_LINES, CLEANER_MIN_PAGES_FOR_REPEATS, CLEANER_REPEATED_LINE_SHARE } from '../../../constants';
import { IParsedPage } from '../interfaces/parsed-document.interface';

/**
 * Words that may precede a page number
 */
const PAGE_WORDS = ['page', 'seite', 'стр.', 'стр', 'сторінка'];

/**
 * Characters that may frame a page number: "- 12 -", "-- 1 of 5 --"
 */
const PAGE_NUMBER_FRAME = new Set(['-', '–', '—', ' ']);

/**
 * "12" or "3 of 10" / "3/10" / "3 из 10" after the frame and the page word are removed
 */
const PAGE_NUMBER = /^\d{1,4}(?: ?(?:of|von|из|з|\/) ?\d{1,4})?$/;

/**
 * Whether a line is only a page number: "12", "- 12 -", "Page 3 of 10", "стр. 4", "-- 1 of 5 --".
 * Written without one big regular expression: nested optional groups around \s* backtrack super-linearly
 *
 * @param {string} line
 *
 * @returns {boolean}
 */
const isPageNumberLine = (line: string): boolean => {
  let start = 0;
  let end = line.length;

  while (start < end && PAGE_NUMBER_FRAME.has(line[start] ?? '')) {
    start++;
  }

  while (end > start && PAGE_NUMBER_FRAME.has(line[end - 1] ?? '')) {
    end--;
  }

  const core = line.slice(start, end).toLowerCase();
  const word = PAGE_WORDS.find(candidate => core.startsWith(candidate));

  return PAGE_NUMBER.test(word === undefined ? core : core.slice(word.length).trimStart());
};

/**
 * Collapses whitespace inside a line and trims it
 *
 * @param {string} line
 *
 * @returns {string}
 */
const normalizeLine = (line: string): string =>
  line
    .replaceAll('\u00a0', ' ')
    .replaceAll(/[ \t]+/g, ' ')
    .trim();

/**
 * Identity of a line for header/footer detection: digits do not matter ("Page 3" = "Page 4")
 *
 * @param {string} line
 *
 * @returns {string}
 */
const lineSignature = (line: string): string => line.replaceAll(/\d+/g, '#').toLowerCase();

/**
 * Indices of the non-empty lines at the top and at the bottom of a page
 *
 * @param {string[]} lines
 *
 * @returns {Set<number>}
 */
const edgeLineIndices = (lines: readonly string[]): Set<number> => {
  const nonEmpty = lines.flatMap((line, index) => (line === '' ? [] : [index]));

  return new Set([...nonEmpty.slice(0, CLEANER_EDGE_LINES), ...nonEmpty.slice(-CLEANER_EDGE_LINES)]);
};

/**
 * Signatures of edge lines that repeat on enough pages to be running headers or footers. A line with a page number
 * ("ENGLISH 9", "www.electrolux.com 12") needs only a few repeats: in a multilingual manual each language has its own
 * footer, on a small share of pages, and often only on odd or even pages
 *
 * @param {string[][]} linesPerPage
 *
 * @returns {Set<string>}
 */
const findRunningLines = (linesPerPage: readonly (readonly string[])[]): Set<string> => {
  if (linesPerPage.length < CLEANER_MIN_PAGES_FOR_REPEATS) {
    return new Set();
  }

  const pagesWithSignature = new Map<string, number>();

  for (const lines of linesPerPage) {
    const signatures = new Set([...edgeLineIndices(lines)].map(index => lineSignature(lines[index] ?? '')));

    for (const signature of signatures) {
      pagesWithSignature.set(signature, (pagesWithSignature.get(signature) ?? 0) + 1);
    }
  }

  const threshold = Math.max(CLEANER_MIN_PAGES_FOR_REPEATS, Math.ceil(linesPerPage.length * CLEANER_REPEATED_LINE_SHARE));

  return new Set(
    [...pagesWithSignature]
      .filter(([signature, pages]) => pages >= (signature.includes('#') ? CLEANER_MIN_PAGES_FOR_REPEATS : threshold))
      .map(([signature]) => signature)
  );
};

/**
 * Removes page furniture from extracted PDF text: soft hyphens, page-number lines and running headers/footers;
 * normalises whitespace and collapses runs of blank lines
 *
 * @param {IParsedPage[]} pages
 *
 * @returns {IParsedPage[]}
 */
export const cleanPages = (pages: readonly IParsedPage[]): IParsedPage[] => {
  const linesPerPage = pages.map(page =>
    page.text
      .replaceAll(/\r\n?/g, '\n')
      .replaceAll(/\u00ad\n?/g, '')
      .replaceAll(/(?<=\p{L})\u2010\n(?=\p{Ll})/gu, '')
      .split('\n')
      .map(normalizeLine)
  );
  const runningLines = findRunningLines(linesPerPage);

  return pages.map((page, pageIndex) => {
    const lines = linesPerPage[pageIndex] ?? [];
    const edges = edgeLineIndices(lines);
    const kept = lines.filter((line, index) => !isPageNumberLine(line) && !(edges.has(index) && runningLines.has(lineSignature(line))));

    return {
      page: page.page,
      text: kept
        .join('\n')
        .replaceAll(/\n{3,}/g, '\n\n')
        .trim()
    };
  });
};
