import { pickDocumentLanguages, pickQueryLanguage } from './query-language.helper';

const MARGIN = 0.02;
const MIN_LEADER_SHARE = 0.1;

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

describe('pickDocumentLanguages() (unit)', () => {
  it('leaves out the language of a stray chunk', () => {
    expect(
      pickDocumentLanguages(
        [
          { language: 'ru', chunks: 44 },
          { language: 'en', chunks: 1 }
        ],
        MIN_LEADER_SHARE
      )
    ).toEqual(['ru']);
  });

  it('keeps a language with exactly 10% of the chunks of the most used one, not with less', () => {
    const usage = (second: number) => [
      { language: 'ru', chunks: 100 },
      { language: 'en', chunks: second }
    ];

    expect(pickDocumentLanguages(usage(10), MIN_LEADER_SHARE)).toEqual(['ru', 'en']);
    expect(pickDocumentLanguages(usage(9), MIN_LEADER_SHARE)).toEqual(['ru']);
  });

  it('measures against the most used language, not all chunks: every language of a manual in twenty stays', () => {
    const usage = Array.from({ length: 20 }, (_, index) => ({ language: `l${index}`, chunks: 50 }));

    expect(pickDocumentLanguages(usage, MIN_LEADER_SHARE)).toEqual(usage.map(({ language }) => language));
  });

  it('keeps the order of the kept languages, the most used first', () => {
    expect(
      pickDocumentLanguages(
        [
          { language: 'ru', chunks: 9 },
          { language: 'en', chunks: 9 },
          { language: 'uk', chunks: 8 },
          { language: 'pl', chunks: 0 },
          { language: 'de', chunks: 3 }
        ],
        MIN_LEADER_SHARE
      )
    ).toEqual(['ru', 'en', 'uk', 'de']);
  });

  it('is empty when the workspace has no chunks', () => {
    expect(pickDocumentLanguages([], MIN_LEADER_SHARE)).toEqual([]);
  });
});
