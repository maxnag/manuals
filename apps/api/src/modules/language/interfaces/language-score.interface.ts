/**
 * One candidate language of a text with the detector's score
 */
export interface ILanguageScore {
  /**
   * ISO 639-1 language code
   *
   * @var {string}
   */
  readonly language: string;

  /**
   * Detector score; comparable only between candidates of the same text
   *
   * @var {number}
   */
  readonly score: number;
}
