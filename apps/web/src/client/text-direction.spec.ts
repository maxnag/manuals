import { textDirection } from './text-direction';

describe('textDirection (unit)', () => {
  it.each(['he', 'ar', 'fa', 'ur', 'yi'])('writes %s right to left', language => {
    expect(textDirection(language)).toBe('rtl');
  });

  it.each(['ru', 'uk', 'en', 'ku'])('writes %s left to right', language => {
    expect(textDirection(language)).toBe('ltr');
  });

  it('lets the browser decide when the language is unknown', () => {
    expect(textDirection(null)).toBe('auto');
  });
});
