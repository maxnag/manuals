import { languageName } from './language-name';

describe('languageName (unit)', () => {
  it('names a language in English', () => {
    expect(languageName('uk')).toBe('Ukrainian');
    expect(languageName('de')).toBe('German');
  });

  it('returns the code itself when it is not a valid language tag', () => {
    expect(languageName('not a code')).toBe('not a code');
  });
});
