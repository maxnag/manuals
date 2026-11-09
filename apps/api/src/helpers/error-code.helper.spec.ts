import { extractErrorCodes, leadingErrorCode } from './error-code.helper';

describe('error-code helper (unit)', () => {
  describe('extractErrorCodes()', () => {
    it.each([
      ['E-15', 'E15'],
      ['E 15', 'E15'],
      ['E15', 'E15'],
      ['Е15 (Cyrillic Е)', 'E15'],
      ['Е-15 (Cyrillic Е)', 'E15'],
      ['F-3', 'F3'],
      ['P10 at 800 W', 'P10']
    ])('normalises "%s" to %s', (text, code) => {
      expect(extractErrorCodes(text)).toEqual([code]);
    });

    it('returns every code once, in order of appearance', () => {
      expect(extractErrorCodes('E-5 means a sensor fault; if E-5 repeats after E 3, call service')).toEqual(['E5', 'E3']);
    });

    it('does not read a Cyrillic preposition before a number as a code', () => {
      expect(extractErrorCodes('С 10 до 12 часов, В 5 минут')).toEqual([]);
    });

    it('ignores letters and digits glued to other words', () => {
      expect(extractErrorCodes('model AE15x and qwen3')).toEqual([]);
    });

    it('ignores capitals without a Latin twin', () => {
      expect(extractErrorCodes('Ж-15')).toEqual([]);
    });
  });

  describe('leadingErrorCode()', () => {
    it('reads the code a table row starts with', () => {
      expect(leadingErrorCode('E-3 Tür nicht richtig geschlossen')).toBe('E3');
      expect(leadingErrorCode('  Е15 Спрацював захист від протікання')).toBe('E15');
    });

    it('is null when the code is not at the start', () => {
      expect(leadingErrorCode('Ошибка E-3 означает открытую дверь')).toBeNull();
    });
  });
});
