import { cleanPages } from './text-cleaner.helper';

const page = (number: number, text: string) => ({ page: number, text });

describe('cleanPages() (unit)', () => {
  it('removes page-number lines in common formats', () => {
    const [cleaned] = cleanPages([page(1, 'Text before\n12\n- 3 -\nPage 3 of 10\nстр. 4\n-- 1 of 5 --\nText after')]);

    expect(cleaned?.text).toBe('Text before\nText after');
  });

  const bodies = ['Safety first.', 'Heating modes.', 'Cleaning steps.'];

  it('removes a running header repeated at the edge of most pages, but keeps the same line inside the content', () => {
    const header = 'Fictio KO-60 User Manual';
    const pages = bodies.map((body, index) => page(index + 1, `${header}\n${body}`));
    const withRepeatInBody = page(4, `${header}\nIntro.\nMore text.\nEven more.\n${header}\nAnd more.\nStill more.\nEnd.`);

    const cleaned = cleanPages([...pages, withRepeatInBody]);

    expect(cleaned.slice(0, 3).map(item => item.text)).toEqual(bodies);
    expect(cleaned[3]?.text).toContain(`Even more.\n${header}\nAnd more.`);
  });

  it('treats lines that differ only in digits as the same running footer', () => {
    const cleaned = cleanPages(bodies.map((body, index) => page(index + 1, `${body}\nSection ${index + 1} — Fictio`)));

    expect(cleaned.map(item => item.text)).toEqual(bodies);
  });

  it('removes a footer with a page number even on a small share of pages (one language of a multilingual manual)', () => {
    const pages = Array.from({ length: 10 }, (_, index) => page(index + 1, `Body ${'abcdefghij'[index]}.`));
    const withFooter = [2, 4, 6].map(number => page(number, `Body on page ${'xyz'[number / 2 - 1]}.\nУКРАЇНСЬКА ${number}`));

    const cleaned = cleanPages([...pages.slice(0, 7), ...withFooter]);

    expect(cleaned.slice(7).map(item => item.text)).toEqual(['Body on page x.', 'Body on page y.', 'Body on page z.']);
  });

  it('keeps an unnumbered line that repeats on fewer than half of the pages', () => {
    const pages = Array.from({ length: 8 }, (_, index) =>
      page(index + 1, index < 3 ? `Notice\nBody ${'abc'[index]}.` : `Body ${'defgh'[index - 3]}.`)
    );

    expect(cleanPages(pages)[0]?.text).toBe('Notice\nBody a.');
  });

  it('joins a word broken at the end of a line by the Unicode hyphen U+2010, keeping real hyphens', () => {
    const [cleaned] = cleanPages([page(1, 'continue cook\u2010\ning, Wi\u2010Fi and microwave-\ncleaning')]);

    expect(cleaned?.text).toBe('continue cooking, Wi\u2010Fi and microwave-\ncleaning');
  });

  it('keeps repeated lines when there are too few pages to tell a header from content', () => {
    const cleaned = cleanPages([page(1, 'Warning\nBody.'), page(2, 'Warning\nBody.')]);

    expect(cleaned.map(item => item.text)).toEqual(['Warning\nBody.', 'Warning\nBody.']);
  });

  it('joins words broken by a soft hyphen and normalises whitespace', () => {
    const [cleaned] = cleanPages([page(1, 'темпера\u00ad\nтура   и\u00a0давление\n\n\n\nконец')]);

    expect(cleaned?.text).toBe('температура и давление\n\nконец');
  });
});
