import { RTL_LANGUAGES } from '../constants';

/**
 * Value of the dir attribute for a text in a language: "auto" lets the browser take the direction from the first
 * strong letter when the language is unknown
 *
 * @param {string | null} language ISO 639-1 code
 *
 * @returns {'ltr' | 'rtl' | 'auto'}
 */
export const textDirection = (language: string | null): 'ltr' | 'rtl' | 'auto' => {
  if (language === null) {
    return 'auto';
  }

  return RTL_LANGUAGES.has(language) ? 'rtl' : 'ltr';
};
