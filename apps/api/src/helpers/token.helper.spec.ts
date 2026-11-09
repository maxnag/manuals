import { countTokens } from './token.helper';

describe('countTokens() (unit)', () => {
  it('counts no tokens in an empty text', () => {
    expect(countTokens('')).toBe(0);
  });

  it('is deterministic and grows with the text', () => {
    const sentence = 'Неисправность датчика температуры.';

    expect(countTokens(sentence)).toBe(countTokens(sentence));
    expect(countTokens(`${sentence} ${sentence}`)).toBeGreaterThan(countTokens(sentence));
  });
});
