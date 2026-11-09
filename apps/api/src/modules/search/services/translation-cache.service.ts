import { Injectable } from '@nestjs/common';

import { QUERY_TRANSLATION_CACHE_SIZE } from '../../../constants';
import { IQueryTranslation } from '../interfaces/query.interface';

/**
 * Least-recently-used cache of query translations — the one piece of state kept between requests, on purpose:
 * translations are made at temperature 0, so a repeated question would get the same answer at the cost of an LLM call.
 * Bounded, per process; a restart empties it
 */
@Injectable()
export class TranslationCacheService {
  /**
   * Entries in recency order: a Map iterates in insertion order, so the first key is the least recently used
   *
   * @var {Map<string, IQueryTranslation>}
   */
  private readonly entries = new Map<string, IQueryTranslation>();

  /**
   * Cached translation of a question into a set of languages; refreshes its recency
   *
   * @param {string} question
   * @param {string[]} languages
   *
   * @returns {IQueryTranslation | undefined}
   */
  get(question: string, languages: readonly string[]): IQueryTranslation | undefined {
    const key = this.keyOf(question, languages);
    const translation = this.entries.get(key);

    if (translation !== undefined) {
      this.entries.delete(key);
      this.entries.set(key, translation);
    }

    return translation;
  }

  /**
   * Stores a translation, evicting the least recently used one when the cache is full
   *
   * @param {string} question
   * @param {string[]} languages
   * @param {IQueryTranslation} translation
   *
   * @returns {void}
   */
  set(question: string, languages: readonly string[], translation: IQueryTranslation): void {
    const key = this.keyOf(question, languages);

    this.entries.delete(key);
    this.entries.set(key, translation);

    if (this.entries.size > QUERY_TRANSLATION_CACHE_SIZE) {
      const [oldest] = this.entries.keys();

      if (oldest !== undefined) {
        this.entries.delete(oldest);
      }
    }
  }

  /**
   * Cache key: the target languages and the question as a JSON array — unambiguous whatever either contains
   *
   * @param {string} question
   * @param {string[]} languages
   *
   * @returns {string}
   */
  private keyOf(question: string, languages: readonly string[]): string {
    return JSON.stringify([languages, question]);
  }
}
