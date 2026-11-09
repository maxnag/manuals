import { Injectable, OnModuleInit } from '@nestjs/common';

import { LANGUAGE_DETECTION_MIN_LETTERS } from '../../../constants';

/**
 * The part of the eld detector this service uses
 */
interface IEldDetector {
  detect(text: string): { readonly language: string };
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
    if (this.detector === null) {
      throw new Error('LanguageDetectorService is used before onModuleInit()');
    }

    const letters = text
      .replaceAll(/[^\p{L}\s]/gu, ' ')
      .replaceAll(/\s+/g, ' ')
      .trim();

    if (letters.replaceAll(' ', '').length < LANGUAGE_DETECTION_MIN_LETTERS) {
      return null;
    }

    return this.detector.detect(letters).language || null;
  }
}
