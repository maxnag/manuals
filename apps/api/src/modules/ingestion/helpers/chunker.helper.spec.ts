import { ChunkTypeEnum, TextBlockTypeEnum } from '@manuals/shared';

import { IChunkingOptions } from '../interfaces/chunk.interface';
import { ITextBlock } from '../interfaces/text-block.interface';
import { chunkBlocks } from './chunker.helper';

/**
 * One token per word keeps the expected sizes readable
 */
const countWords = (text: string): number => text.split(/\s+/).filter(Boolean).length;

const options: IChunkingOptions = { maxTokens: 20, overlapTokens: 6, sectionMinTokens: 10, minTokens: 0 };

const blockOf = (type: TextBlockTypeEnum, text: string, overrides: Partial<ITextBlock> = {}): ITextBlock => ({
  type,
  text,
  page: null,
  section: '1. Safety',
  language: 'en',
  ...overrides
});

const paragraph = (text: string, overrides: Partial<ITextBlock> = {}) => blockOf(TextBlockTypeEnum.PARAGRAPH, text, overrides);
const heading = (text: string, overrides: Partial<ITextBlock> = {}) => blockOf(TextBlockTypeEnum.HEADING, text, overrides);
const table = (text: string, overrides: Partial<ITextBlock> = {}) => blockOf(TextBlockTypeEnum.TABLE, text, overrides);

/**
 * A sentence of exactly n words. It starts with a capital: by Unicode sentence rules (UAX #29) a full stop followed
 * by a lower-case word is not a sentence boundary
 */
const sentence = (words: number, tag: string): string =>
  `${tag.toUpperCase()} ${Array.from({ length: words - 2 }, () => tag).join(' ')} end.`;

describe('chunkBlocks() (unit)', () => {
  it('never exceeds the limit and never splits a sentence', () => {
    const sentences = [sentence(8, 'a'), sentence(8, 'b'), sentence(8, 'c'), sentence(8, 'd')];

    const chunks = chunkBlocks([paragraph(sentences.join(' '))], { ...options, overlapTokens: 0 }, countWords);

    expect(chunks.every(chunk => chunk.tokenCount <= options.maxTokens)).toBe(true);
    expect(chunks.map(chunk => chunk.content)).toEqual([`${sentences[0]} ${sentences[1]}`, `${sentences[2]} ${sentences[3]}`]);
  });

  it('starts the next chunk of the same section with the trailing sentences of the previous one', () => {
    const sentences = [sentence(8, 'a'), sentence(5, 'b'), sentence(8, 'c')];

    const [first, second] = chunkBlocks([paragraph(sentences.join(' '))], options, countWords);

    expect(first?.content).toBe(`${sentences[0]} ${sentences[1]}`);
    expect(second?.content).toBe(`${sentences[1]} ${sentences[2]}`);
  });

  it('keeps a table that fits in one piece, moving it to the next chunk instead of splitting it', () => {
    const codes = '| E-1 | No water |\n| E-2 | Door open |';

    const chunks = chunkBlocks([paragraph(sentence(12, 'a')), table(codes)], options, countWords);

    expect(chunks.map(chunk => chunk.type)).toEqual([ChunkTypeEnum.TEXT, ChunkTypeEnum.TABLE]);
    expect(chunks[1]?.content).toBe(codes);
  });

  it('splits an oversized table by rows and repeats the Markdown header in every part', () => {
    const header = '| Code | Cause |\n|---|---|';
    const rows = Array.from({ length: 6 }, (_, index) => `| E-${index} | cause ${index} |`);

    const chunks = chunkBlocks([table([header, ...rows].join('\n'))], options, countWords);

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every(chunk => chunk.content.startsWith(header) && chunk.tokenCount <= options.maxTokens)).toBe(true);
    expect(chunks.flatMap(chunk => chunk.content.split('\n').slice(2))).toEqual(rows);
  });

  it('never mixes languages in one chunk and does not overlap across them', () => {
    const chunks = chunkBlocks(
      [
        paragraph('Do not use metal.'),
        paragraph('Kein Metall verwenden.', { language: 'de' }),
        paragraph('Не используйте металл.', { language: 'ru' })
      ],
      options,
      countWords
    );

    expect(chunks.map(chunk => [chunk.language, chunk.content])).toEqual([
      ['en', 'Do not use metal.'],
      ['de', 'Kein Metall verwenden.'],
      ['ru', 'Не используйте металл.']
    ]);
  });

  it('closes a chunk at a top-level section and merges small subsections of one section', () => {
    const chunks = chunkBlocks(
      [
        heading('5. Cleaning', { section: '5. Cleaning' }),
        paragraph('Filter weekly.', { section: '5. Cleaning › Filter' }),
        paragraph('Drum monthly.', { section: '5. Cleaning › Drum' }),
        heading('6. Error codes', { section: '6. Error codes' }),
        table('| E-1 | No water |', { section: '6. Error codes' })
      ],
      options,
      countWords
    );

    expect(chunks.map(chunk => chunk.section)).toEqual(['5. Cleaning | 5. Cleaning › Filter | 5. Cleaning › Drum', '6. Error codes']);
  });

  it('closes a chunk at a subsection once it has the minimum size, without overlap', () => {
    const chunks = chunkBlocks(
      [paragraph(sentence(12, 'a'), { section: '5. Cleaning › Filter' }), paragraph('Drum monthly.', { section: '5. Cleaning › Drum' })],
      options,
      countWords
    );

    expect(chunks.map(chunk => chunk.content)).toEqual([sentence(12, 'a'), 'Drum monthly.']);
  });

  it('moves a heading to the chunk it introduces and keeps the document title with the first section', () => {
    const chunks = chunkBlocks(
      [
        heading('Fictio KO-60', { section: null, language: 'de' }),
        heading('1. Safety'),
        paragraph(sentence(16, 'a')),
        heading('Details'),
        paragraph(sentence(10, 'b'))
      ],
      options,
      countWords
    );

    expect(chunks[0]?.content).toBe(`Fictio KO-60\n\n1. Safety\n\n${sentence(16, 'a')}`);
    expect(chunks[1]?.content).toBe(`Details\n\n${sentence(10, 'b')}`);
  });

  it('reports the page range of a chunk', () => {
    const [chunk] = chunkBlocks([paragraph('First page.', { page: 3 }), paragraph('Next page.', { page: 4 })], options, countWords);

    expect(chunk).toMatchObject({ pageFrom: 3, pageTo: 4, index: 0 });
  });

  describe('small chunks', () => {
    const withMinimum = { ...options, minTokens: 5 };

    it('merges a chunk below the minimum with its neighbour of the same top-level section', () => {
      const chunks = chunkBlocks(
        [
          paragraph(sentence(12, 'a'), { section: '9. Data › 9.1 Plate', page: 17 }),
          paragraph('Left front.', { section: '9. Data › 9.2 Zones', page: 18 })
        ],
        withMinimum,
        countWords
      );

      expect(chunks).toHaveLength(1);
      expect(chunks[0]).toMatchObject({
        content: `${sentence(12, 'a')}\n\nLeft front.`,
        section: '9. Data › 9.1 Plate | 9. Data › 9.2 Zones',
        pageFrom: 17,
        pageTo: 18
      });
    });

    it('keeps a small chunk alone across top-level sections and languages', () => {
      const chunks = chunkBlocks(
        [
          paragraph(sentence(12, 'a'), { section: '9. Data' }),
          paragraph('Recycle it.', { section: '10. Environment' }),
          paragraph('Утилизируйте.', { section: '10. Environment', language: 'ru' })
        ],
        withMinimum,
        countWords
      );

      expect(chunks.map(chunk => chunk.content)).toEqual([sentence(12, 'a'), 'Recycle it.', 'Утилизируйте.']);
      expect(chunks.map(chunk => chunk.index)).toEqual([0, 1, 2]);
    });

    it('does not merge when the result would exceed the limit', () => {
      const chunks = chunkBlocks(
        [
          paragraph(sentence(18, 'a'), { section: '9. Data › 9.1 Plate' }),
          paragraph('Left front rear.', { section: '9. Data › 9.2 Zones' })
        ],
        withMinimum,
        countWords
      );

      expect(chunks).toHaveLength(2);
    });
  });
});
