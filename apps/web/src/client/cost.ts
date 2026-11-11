import type { ICatalogChatModel, ICatalogEmbeddingModel } from '@manuals/shared';

import {
  COST_MIN_SHOWN_USD,
  COST_PAGES_PER_QUOTE,
  COST_PAGE_TOKENS,
  COST_QUESTIONS_PER_QUOTE,
  COST_QUESTION_INPUT_TOKENS,
  COST_QUESTION_OUTPUT_TOKENS,
  COST_TOKENS_PER_PRICE_UNIT
} from '../constants';

/**
 * Rough cost of COST_QUESTIONS_PER_QUOTE typical questions with a chat model, in USD: people compare money, not tokens
 *
 * @param {ICatalogChatModel} model
 *
 * @returns {number}
 */
export const questionsCost = (model: ICatalogChatModel): number =>
  ((COST_QUESTION_INPUT_TOKENS * model.price_input + COST_QUESTION_OUTPUT_TOKENS * model.price_output) * COST_QUESTIONS_PER_QUOTE) /
  COST_TOKENS_PER_PRICE_UNIT;

/**
 * Rough cost of indexing COST_PAGES_PER_QUOTE manual pages with an embedding model, in USD
 *
 * @param {ICatalogEmbeddingModel} model
 *
 * @returns {number}
 */
export const indexingCost = (model: ICatalogEmbeddingModel): number =>
  (COST_PAGE_TOKENS * COST_PAGES_PER_QUOTE * model.price_input) / COST_TOKENS_PER_PRICE_UNIT;

/**
 * An amount of US dollars for people: "$0.70", or "less than 1¢" for what rounds to nothing
 *
 * @param {number} usd
 *
 * @returns {string}
 */
export const formatUSD = (usd: number): string => (usd < COST_MIN_SHOWN_USD ? 'less than 1¢' : `$${usd.toFixed(2)}`);
