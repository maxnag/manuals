/**
 * How much of the searched documents is written in one language
 */
export interface ILanguageUsage {
  /**
   * ISO 639-1 language of the chunks
   *
   * @var {string}
   */
  readonly language: string;

  /**
   * Number of ready chunks in that language
   *
   * @var {number}
   */
  readonly chunks: number;
}
