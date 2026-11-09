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

  it('reads category and title from the frontmatter and returns the body as one page without a number', () => {
    const parsed = markdownParserService.parse(
      Buffer.from('\uFEFF---\ntitle: Fictio KO-60\ncategory: oven\nlanguages: [ru]\n---\n# Body\n')
    );

    expect(parsed).toEqual({
      format: DocumentFormatEnum.MARKDOWN,
      pageCount: null,
      pages: [{ page: null, text: '# Body\n' }],
      metadata: { title: 'Fictio KO-60', category: 'oven' },
      outline: []
    });
  });

  it('returns empty metadata without frontmatter', () => {
    expect(markdownParserService.parse(Buffer.from('# Body')).metadata).toEqual({});
  });

  it('ignores frontmatter fields of the wrong type', () => {
    expect(markdownParserService.parse(Buffer.from('---\ncategory: 42\n---\nBody')).metadata).toEqual({
      category: undefined,
      title: undefined
    });
  });

  it('rejects malformed YAML', () => {
    expect(() => markdownParserService.parse(Buffer.from('---\ncategory: [oven\n---\nBody'))).toThrow();
  });
});
