import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PDFParse } from 'pdf-parse';

import { DocumentFormatEnum } from '@manuals/shared';

import { PDFParserService } from './p-d-f-parser.service';

jest.mock('pdf-parse', () => ({ PDFParse: jest.fn() }));

const TEXT_PAGE = 'Fehler E-3: Tür nicht richtig geschlossen. Tür öffnen und fest schließen.';

describe('PDFParserService (unit)', () => {
  let moduleFixture: TestingModule;
  let pdfParserService: PDFParserService;
  let parser: PDFParse;

  const usePages = (pages: string[], title?: unknown) => {
    jest.spyOn(parser, 'getInfo').mockResolvedValue({ info: { Title: title } } as never);
    jest
      .spyOn(parser, 'getText')
      .mockResolvedValue({ total: pages.length, pages: pages.map((text, index) => ({ num: index + 1, text })) } as never);
  };

  beforeEach(async () => {
    parser = createMock<PDFParse>();
    jest.mocked(PDFParse).mockImplementation(() => parser);
    moduleFixture = await Test.createTestingModule({ providers: [PDFParserService] }).compile();
    pdfParserService = moduleFixture.get<PDFParserService>(PDFParserService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(pdfParserService).toBeDefined();
  });

  it('returns the text of every page with its number and the trimmed title', async () => {
    usePages([TEXT_PAGE, TEXT_PAGE], '  Fictio Lumen MW-25  ');

    const parsed = await pdfParserService.parse(Buffer.from('%PDF-'), 'microwave.pdf');

    expect(parsed).toEqual({
      format: DocumentFormatEnum.PDF,
      pageCount: 2,
      pages: [
        { page: 1, text: TEXT_PAGE },
        { page: 2, text: TEXT_PAGE }
      ],
      metadata: { title: 'Fictio Lumen MW-25' },
      outline: []
    });
  });

  it.each([undefined, '   ', 42, 'Title', 'untitled', 'Microsoft Word - manual.docx'])(
    'leaves the title undefined when the PDF has none usable (%p)',
    async title => {
      usePages([TEXT_PAGE], title);

      await expect(pdfParserService.parse(Buffer.from('%PDF-'), 'microwave.pdf')).resolves.toMatchObject({
        metadata: { title: undefined }
      });
    }
  );

  it('flattens the bookmarks with their level, top-level bookmarks being level 2', async () => {
    usePages([TEXT_PAGE]);
    jest.spyOn(parser, 'getInfo').mockResolvedValue({
      info: {},
      outline: [
        { title: 'CONTENTS', items: [] },
        {
          title: '1. SAFETY INFORMATION',
          items: [{ title: '1.1 Children safety', items: [{ title: ' ', items: [{ title: 'Deep', items: [] }] }] }]
        }
      ]
    } as never);

    const parsed = await pdfParserService.parse(Buffer.from('%PDF-'), 'hob.pdf');

    expect(parsed.outline).toEqual([
      { title: 'CONTENTS', level: 2 },
      { title: '1. SAFETY INFORMATION', level: 2 },
      { title: '1.1 Children safety', level: 3 },
      { title: 'Deep', level: 5 }
    ]);
  });

  it('warns about pages without a text layer', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    usePages([TEXT_PAGE, '', '12']);

    await pdfParserService.parse(Buffer.from('%PDF-'), 'scan.pdf');

    expect(warnSpy).toHaveBeenCalledWith('scan.pdf: 2 of 3 pages have almost no text (scans or pictures)');
  });

  it('releases the parser even when the PDF cannot be read', async () => {
    const destroySpy = jest.spyOn(parser, 'destroy').mockResolvedValue();

    jest.spyOn(parser, 'getInfo').mockRejectedValue(new Error('Invalid PDF structure'));

    await expect(pdfParserService.parse(Buffer.from('not a pdf'), 'broken.pdf')).rejects.toThrow('Invalid PDF structure');
    expect(destroySpy).toHaveBeenCalledTimes(1);
  });
});
