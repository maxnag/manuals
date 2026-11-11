import type { ICatalogChatModel } from '@manuals/shared';

import { formatUSD, indexingCost, questionsCost } from './cost';

/**
 * Chat model with the given prices, USD per 1M tokens
 */
const model = (priceInput: number, priceOutput: number): ICatalogChatModel => ({
  id: 1,
  model: 'gpt-6-luna',
  label: 'GPT-6 Luna',
  is_default: true,
  price_input: priceInput,
  price_cached_input: priceInput / 10,
  price_output: priceOutput
});

describe('cost (unit)', () => {
  it('prices 1,000 typical questions: 3,000 input and 800 output tokens each', () => {
    expect(questionsCost(model(0.1, 0.5))).toBeCloseTo(0.7);
    expect(questionsCost(model(1, 5))).toBeCloseTo(7);
  });

  it('prices indexing 100 pages of 500 tokens', () => {
    expect(indexingCost({ model: 'text-embedding-3-small', dims: 1536, price_input: 0.02 })).toBeCloseTo(0.001);
  });

  it.each([
    [0.7, '$0.70'],
    [7, '$7.00'],
    [0.01, '$0.01'],
    [0.001, 'less than 1¢'],
    [0, 'less than 1¢']
  ])('shows %f as %s', (usd, text) => {
    expect(formatUSD(usd)).toBe(text);
  });
});
