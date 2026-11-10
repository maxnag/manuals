/**
 * English names of languages, e.g. "uk" → "Ukrainian"
 */
const LANGUAGE_NAMES = new Intl.DisplayNames(['en'], { type: 'language' });

/**
 * Readable name of an ISO 639-1 code; the code itself when the browser does not know it
 *
 * @param {string} code
 *
 * @returns {string}
 */
export const languageName = (code: string): string => {
  try {
    return LANGUAGE_NAMES.of(code) ?? code;
  } catch {
    return code;
  }
};
