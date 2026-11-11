import { keyHint } from './key-hint.helper';

describe('key-hint.helper (unit)', () => {
  it('keeps the provider prefix and the last four characters', () => {
    expect(keyHint('sk-proj-0123456789abcdefghij')).toBe('sk-…ghij');
  });

  it('never shows the middle of the key', () => {
    expect(keyHint('sk-proj-0123456789abcdefghij')).not.toContain('0123456789');
  });
});
