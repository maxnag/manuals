import { pickQueryLanguage } from './query-language.helper';

const MARGIN = 0.02;

describe('pickQueryLanguage() (unit)', () => {
  it('keeps the best language when the documents are written in it', () => {
    expect(
      pickQueryLanguage(
        [
          { language: 'ru', score: 0.83 },
          { language: 'uk', score: 0.83 }
        ],
        ['uk', 'ru'],
        MARGIN
      )
    ).toBe('ru');
  });

  it('breaks a near tie in favour of a document language ("пиролиз": bg / ru)', () => {
    expect(
      pickQueryLanguage(
        [
          { language: 'bg', score: 0.82 },
          { language: 'sr', score: 0.82 },
          { language: 'ru', score: 0.815 }
        ],
        ['uk', 'ru'],
        MARGIN
      )
    ).toBe('ru');
  });

  it('breaks a tie exactly at the margin, not beyond it', () => {
    const ranking = (second: number) => [
      { language: 'es', score: 0.75 },
      { language: 'en', score: second }
    ];

    expect(pickQueryLanguage(ranking(0.73), ['en'], MARGIN)).toBe('en');
    expect(pickQueryLanguage(ranking(0.72), ['en'], MARGIN)).toBe('es');
  });

  it('keeps a clear winner no document is written in: that question needs translating (be / uk)', () => {
    expect(
      pickQueryLanguage(
        [
          { language: 'be', score: 0.84 },
          { language: 'uk', score: 0.79 }
        ],
        ['uk', 'ru'],
        MARGIN
      )
    ).toBe('be');
  });

  it('keeps the best language when the workspace has no documents', () => {
    expect(pickQueryLanguage([{ language: 'pl', score: 0.8 }], [], MARGIN)).toBe('pl');
  });

  it('is null when the detector could not tell', () => {
    expect(pickQueryLanguage([], ['ru'], MARGIN)).toBeNull();
  });
});
