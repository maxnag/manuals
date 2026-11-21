import { Injectable, OnModuleInit } from '@nestjs/common';

import { LANGUAGE_DETECTION_MIN_LETTERS } from '../../../constants';
import { ILanguageScore } from '../interfaces/language-score.interface';

/**
 * The part of the eld detector this service uses
 */
interface IEldDetector {
  detect(text: string): { readonly language: string; getScores(): Record<string, number> };
}

/**
 * Language detection with eld (n-gram based, "medium" dictionary). Chosen on a benchmark of fixture text:
 * 16 of 16 correct, including two-word headings and the Russian / Ukrainian pair that franc and tinyld confuse
 */
@Injectable()
export class LanguageDetectorService implements OnModuleInit {
  /**
   * Detector; eld is an ES module without a CommonJS entry, so it is loaded with a dynamic import on startup
   *
   * @var {IEldDetector | null}
   */
  private detector: IEldDetector | null = null;

  /**
   * Loads the detector and its dictionary
   *
   * @returns {Promise<void>}
   */
  async onModuleInit(): Promise<void> {
    const { eld } = await import('eld/medium');

    this.detector = eld;
  }

  /**
   * ISO 639-1 language of a text; null when the text has too few letters to tell
   *
   * @param {string} text
   *
   * @throws {Error} If called before the module is initialised
   *
   * @returns {string | null}
   */
  detect(text: string): string | null {
    const detector = this.ready();
    const letters = this.lettersOf(text);

    return letters === null ? null : detector.detect(letters).language || null;
  }

  /**
   * Every candidate language of a text, the best first; empty when the text has too few letters to tell.
   * On one- or two-word texts the right language is often a near tie with a neighbor (uk / bg, en / es) —
   * the caller can break such ties with what it knows about the context
   *
   * @param {string} text
   *
   * @throws {Error} If called before the module is initialized
   *
   * @returns {ILanguageScore[]}
   */
  rank(text: string): ILanguageScore[] {
    const detector = this.ready();
    const letters = this.lettersOf(text);

    if (letters === null) {
      return [];
    }

    return Object.entries(detector.detect(letters).getScores())
      .map(([language, score]) => ({ language, score }))
      .sort((a, b) => b.score - a.score);
  }

  /**
   * The letters of a text separated by single spaces; null when there are too few to tell the language
   *
   * @param {string} text
   *
   * @returns {string | null}
   */
  private lettersOf(text: string): string | null {
    const letters = text
      .replaceAll(/[^\p{L}\s]/gu, ' ')
      .replaceAll(/\s+/g, ' ')
      .trim();

    return letters.replaceAll(' ', '').length < LANGUAGE_DETECTION_MIN_LETTERS ? null : letters;
  }

  /**
   * The loaded detector
   *
   * @throws {Error} If called before the module is initialised
   *
   * @returns {IEldDetector}
   */
  private ready(): IEldDetector {
    if (this.detector === null) {
      throw new Error('LanguageDetectorService is used before onModuleInit()');
    }

    return this.detector;
  }
}
