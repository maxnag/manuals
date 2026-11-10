/**
 * Cyrillic capitals that look exactly like Latin ones; users type them in codes ("Е15" with a Cyrillic "Е")
 */
const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
  А: 'A',
  В: 'B',
  Е: 'E',
  К: 'K',
  М: 'M',
  Н: 'H',
  О: 'O',
  Р: 'P',
  С: 'C',
  Т: 'T',
  У: 'Y',
  Х: 'X'
};

/**
 * Candidate code: 1–3 capitals, an optional dash or space, 1–3 digits, not glued to other letters or digits
 */
const CODE_CANDIDATE = /(?<![\p{L}\d])(\p{Lu}{1,3})([-\s]?)(\d{1,3})(?![\p{L}\d])/gu;

/**
 * The same candidate anchored at the start of a line
 */
const LEADING_CODE_CANDIDATE = /^\s*(\p{Lu}{1,3})([-\s]?)(\d{1,3})(?![\p{L}\d])/u;

/**
 * Maps look-alike Cyrillic capitals to Latin; null when any letter has no Latin twin
 *
 * @param {string} letters
 *
 * @returns {string | null}
 */
const toLatin = (letters: string): string | null => {
  let latin = '';

  for (const letter of letters) {
    const mapped = /[A-Z]/.test(letter) ? letter : CYRILLIC_TO_LATIN[letter];

    if (mapped === undefined) {
      return null;
    }

    latin += mapped;
  }

  return latin;
};

/**
 * Canonical form of one matched candidate: "E-15", "E 15", "Е15" (Cyrillic) → "E15".
 * A Cyrillic candidate separated by a space ("С 10" — "from 10" in Ukrainian) is a word, not a code
 *
 * @param {string} letters
 * @param {string} separator
 * @param {string} digits
 *
 * @returns {string | null}
 */
const canonicalCode = (letters: string, separator: string, digits: string): string | null => {
  const latin = toLatin(letters);

  if (latin === null || (latin !== letters && /\s/.test(separator))) {
    return null;
  }

  return `${latin}${digits}`;
};

/**
 * Every error code mentioned in a text, in canonical form, without duplicates.
 * The single implementation shared by ingestion, retrieval and answer post-validation
 *
 * @param {string} text
 *
 * @returns {string[]}
 */
export const extractErrorCodes = (text: string): string[] => {
  const codes = new Set<string>();

  for (const [, letters = '', separator = '', digits = ''] of text.matchAll(CODE_CANDIDATE)) {
    const code = canonicalCode(letters, separator, digits);

    if (code !== null) {
      codes.add(code);
    }
  }

  return [...codes];
};

/**
 * Canonical code a line starts with, e.g. a row of an error table; null when the line does not start with a code
 *
 * @param {string} line
 *
 * @returns {string | null}
 */
export const leadingErrorCode = (line: string): string | null => {
  const match = LEADING_CODE_CANDIDATE.exec(line);

  if (match === null) {
    return null;
  }

  const [, letters = '', separator = '', digits = ''] = match;

  return canonicalCode(letters, separator, digits);
};
