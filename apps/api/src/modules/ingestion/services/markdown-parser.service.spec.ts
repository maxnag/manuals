import { Test, TestingModule } from '@nestjs/testing';

import { DocumentFormatEnum } from '@manuals/shared';

import { MarkdownParserService } from './markdown-parser.service';

describe('MarkdownParserService (unit)', () => {
  let moduleFixture: TestingModule;
  let markdownParserService: MarkdownParserService;

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({ providers: [MarkdownParserService] }).compile();
    markdownParserService = moduleFixture.get<MarkdownParserService>(MarkdownParserService);
  });

  afterEach(async () => {
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(markdownParserService).toBeDefined();
  });

  it('reads categories and title from the frontmatter and returns the body as one page without a number', () => {
    const parsed = markdownParserService.parse(
      Buffer.from('\uFEFF---\ntitle: Fictio KO-60\ncategories: [oven, kitchen]\nlanguages: [ru]\n---\n# Body\n')
    );

    expect(parsed).toEqual({
      format: DocumentFormatEnum.MARKDOWN,
      pageCount: null,
      pages: [{ page: null, text: '# Body\n' }],
      metadata: { title: 'Fictio KO-60', categories: ['oven', 'kitchen'] },
      outline: []
    });
  });

  it('returns empty metadata without frontmatter', () => {
    expect(markdownParserService.parse(Buffer.from('# Body')).metadata).toEqual({});
  });

  it('ignores frontmatter fields of the wrong type', () => {
    expect(markdownParserService.parse(Buffer.from('---\ncategories: 42\n---\nBody')).metadata).toEqual({
      categories: undefined,
      title: undefined
    });
  });

  it('takes one category written as a string', () => {
    expect(markdownParserService.parse(Buffer.from('---\ncategories: oven\n---\nBody')).metadata.categories).toEqual(['oven']);
  });

  it.each([
    ['a list with anything but strings', 'categories: [oven, 2024]'],
    ['the old single field', 'category: oven']
  ])('takes no categories from %s', (_case, field) => {
    expect(markdownParserService.parse(Buffer.from(`---\n${field}\n---\nBody`)).metadata.categories).toBeUndefined();
  });

  it('rejects malformed YAML', () => {
    expect(() => markdownParserService.parse(Buffer.from('---\ncategories: [oven\n---\nBody'))).toThrow();
  });
});
