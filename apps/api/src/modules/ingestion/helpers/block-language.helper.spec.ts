import { TextBlockTypeEnum } from '@manuals/shared';

import { ITextBlock } from '../interfaces/text-block.interface';
import { assignBlockLanguages } from './block-language.helper';

/**
 * One letter per language: a paragraph is that letter repeated, so its language and its number of letters are exact
 */
const LETTER_BY_LANGUAGE: Readonly<Record<string, string>> = { ru: 'я', en: 'e', bg: 'ъ', de: 'd', fr: 'f' };

const paragraph = (section: string, language: string, letters: number): ITextBlock => ({
  type: TextBlockTypeEnum.PARAGRAPH,
  text: (LETTER_BY_LANGUAGE[language] as string).repeat(letters),
  page: null,
  section,
  language: null
});

const detect = (text: string): string | null =>
  Object.keys(LETTER_BY_LANGUAGE).find(language => text.startsWith(LETTER_BY_LANGUAGE[language] as string)) ?? null;

/**
 * Languages given to the blocks of every section
 */
const languagesBySection = (blocks: readonly ITextBlock[]): Record<string, (string | null)[]> => {
  const languages: Record<string, (string | null)[]> = {};

  for (const block of assignBlockLanguages(blocks, detect)) {
    const section = block.section ?? '';

    languages[section] = [...new Set([...(languages[section] ?? []), block.language])];
  }

  return languages;
};

describe('assignBlockLanguages() (unit)', () => {
  describe('a quotation in another language', () => {
    it('leaves a section its own language when a longer quotation would outvote it', () => {
      const blocks = [paragraph('1', 'ru', 900), paragraph('2', 'ru', 100), paragraph('2', 'en', 200)];

      expect(languagesBySection(blocks)).toEqual({ '1': ['ru'], '2': ['ru'] });
    });

    it('is a language below 30% of the document letters of the host, not at 30%', () => {
      const withQuotationOf = (letters: number): ITextBlock[] => [
        paragraph('1', 'ru', 900),
        paragraph('2', 'ru', 100),
        paragraph('2', 'en', letters)
      ];

      expect(languagesBySection(withQuotationOf(299))).toEqual({ '1': ['ru'], '2': ['ru'] });
      expect(languagesBySection(withQuotationOf(300))).toEqual({ '1': ['ru'], '2': ['en'] });
    });

    it('needs 40 letters of the host in the section: a shorter line of it does not make the rest a quotation', () => {
      const withHostOf = (letters: number): ITextBlock[] => [
        paragraph('1', 'ru', 900),
        paragraph('2', 'ru', letters),
        paragraph('2', 'en', 200)
      ];

      expect(languagesBySection(withHostOf(40))).toEqual({ '1': ['ru'], '2': ['ru'] });
      expect(languagesBySection(withHostOf(39))).toEqual({ '1': ['ru'], '2': ['en'] });
    });

    it('does not touch a section written only in the smaller language', () => {
      const blocks = [paragraph('1', 'ru', 900), paragraph('2', 'en', 200)];

      expect(languagesBySection(blocks)).toEqual({ '1': ['ru'], '2': ['en'] });
    });

    it('keeps the majority vote between languages of comparable size: a misdetected paragraph of a bilingual manual', () => {
      const blocks = [paragraph('1', 'ru', 1000), paragraph('2', 'bg', 700), paragraph('2', 'ru', 100)];

      expect(languagesBySection(blocks)).toEqual({ '1': ['ru'], '2': ['bg'] });
    });

    it('is measured against the languages of its own section, not against the leading language of the document', () => {
      const blocks = [paragraph('1', 'ru', 1000), paragraph('2', 'de', 100), paragraph('2', 'fr', 150), paragraph('3', 'de', 300)];

      expect(languagesBySection(blocks)).toEqual({ '1': ['ru'], '2': ['fr'], '3': ['de'] });
    });
  });
});
