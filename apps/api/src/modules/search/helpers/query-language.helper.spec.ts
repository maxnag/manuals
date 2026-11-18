import { pickDocumentLanguages, pickTextLanguage } from './query-language.helper';

const MARGIN = 0.02;
const MIN_LEADER_SHARE = 0.1;

describe('pickTextLanguage() (unit)', () => {
  it('keeps the best language when the documents are written in it', () => {
    expect(
      pickTextLanguage(
        '',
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
      pickTextLanguage(
        '',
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

    expect(pickTextLanguage('', ranking(0.73), ['en'], MARGIN)).toBe('en');
    expect(pickTextLanguage('', ranking(0.72), ['en'], MARGIN)).toBe('es');
  });

  it('keeps a clear winner no document is written in: that question needs translating (be / uk)', () => {
    expect(
      pickTextLanguage(
        '',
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
    expect(pickTextLanguage('', [{ language: 'pl', score: 0.8 }], [], MARGIN)).toBe('pl');
  });

  it('drops a language whose alphabet lacks a letter of the text: a Ukrainian answer at the margin stays Ukrainian', () => {
    expect(
      pickTextLanguage(
        'Посудомийна машина. Відкладений старт можна встановити від 1 до 24 годин.',
        [
          { language: 'uk', score: 0.822 },
          { language: 'ru', score: 0.802 }
        ],
        ['ru'],
        MARGIN
      )
    ).toBe('uk');
  });

  it('lets the preferred language win a near tie its letters allow (a short Russian answer: bg / ru)', () => {
    expect(
      pickTextLanguage(
        'Посудомойка Clara DW45: задержка старта доступна от 1 до 24 часов.',
        [
          { language: 'bg', score: 0.817 },
          { language: 'ru', score: 0.816 },
          { language: 'uk', score: 0.807 }
        ],
        ['ru'],
        MARGIN
      )
    ).toBe('ru');
  });

  it('without a hint, takes the best tied language the letters allow (a dead heat uk / ru on a sentence with "ы")', () => {
    expect(
      pickTextLanguage(
        'Сколько соли засыпать, чтобы машина работала?',
        [
          { language: 'uk', score: 0.834 },
          { language: 'ru', score: 0.834 }
        ],
        [],
        MARGIN
      )
    ).toBe('ru');
  });

  it('takes no evidence from a missing letter: a Ukrainian sentence without і ї є stays Ukrainian', () => {
    expect(
      pickTextLanguage(
        'Як розморозити холодильник?',
        [
          { language: 'uk', score: 0.81 },
          { language: 'ru', score: 0.8 }
        ],
        [],
        MARGIN
      )
    ).toBe('uk');
  });

  it('applies the letters only inside a near tie: a clear winner stays', () => {
    expect(
      pickTextLanguage(
        'Сколько соли засыпать, чтобы машина работала?',
        [
          { language: 'uk', score: 0.84 },
          { language: 'ru', score: 0.79 }
        ],
        ['ru'],
        MARGIN
      )
    ).toBe('uk');
  });

  it('keeps the best language when the letters rule out every tied one (a mixed ru / uk text)', () => {
    expect(
      pickTextLanguage(
        'Фильтр чистіть щотижня, иначе вода не уйдёт',
        [
          { language: 'ru', score: 0.82 },
          { language: 'uk', score: 0.81 }
        ],
        ['uk'],
        MARGIN
      )
    ).toBe('ru');
  });

  it('is null when the detector could not tell', () => {
    expect(pickTextLanguage('', [], ['ru'], MARGIN)).toBeNull();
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
