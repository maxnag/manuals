import { Test, TestingModule } from '@nestjs/testing';

import { LanguageDetectorService } from './language-detector.service';

describe('LanguageDetectorService (unit)', () => {
  let moduleFixture: TestingModule;
  let languageDetectorService: LanguageDetectorService;

  beforeAll(async () => {
    moduleFixture = await Test.createTestingModule({ providers: [LanguageDetectorService] }).compile();
    await moduleFixture.init();
    languageDetectorService = moduleFixture.get<LanguageDetectorService>(LanguageDetectorService);
  });

  afterAll(async () => {
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(languageDetectorService).toBeDefined();
  });

  it.each([
    ['ru', 'Неисправность датчика температуры. Выключите прибор, подождите 10 минут и включите снова.'],
    ['uk', 'Утримуйте кнопку P 5 секунд, щоб увійти в меню налаштувань.'],
    ['en', 'Clean the pump filter every 2 months, or whenever error E-5 appears.'],
    ['de', 'Tür nicht richtig geschlossen'],
    ['pl', 'Piekarnik pokazuje błąd E-5, co robić?'],
    ['ru', 'Меры безопасности'],
    ['uk', 'Як увімкнути відкладений старт?']
  ])('detects %s', (language, text) => {
    expect(languageDetectorService.detect(text)).toBe(language);
  });

  it.each(['E-15', '800 W', '12', 'Ok'])('returns null for "%s" — too few letters to tell', text => {
    expect(languageDetectorService.detect(text)).toBeNull();
  });

  describe('rank()', () => {
    it('lists the candidate languages best first, the best one being what detect() returns', () => {
      const ranking = languageDetectorService.rank('Как включить блокировку от детей?');

      expect(ranking[0]?.language).toBe(languageDetectorService.detect('Как включить блокировку от детей?'));
      expect(ranking.length).toBeGreaterThan(1);
      expect(ranking.map(candidate => candidate.score)).toEqual([...ranking.map(candidate => candidate.score)].sort((a, b) => b - a));
    });

    it('shows the near tie of a one-word question: the right language is within 0.02 of the best, not first', () => {
      const ranking = languageDetectorService.rank('пиролиз');
      const best = ranking[0]?.score ?? 0;
      const ru = ranking.find(candidate => candidate.language === 'ru');

      expect(ranking[0]?.language).not.toBe('ru');
      expect(best - (ru?.score ?? 0)).toBeLessThanOrEqual(0.02);
    });

    it('is empty for a text with too few letters', () => {
      expect(languageDetectorService.rank('E-5?')).toEqual([]);
    });
  });

  it.each([
    ['detect', (service: LanguageDetectorService) => service.detect('E')],
    ['rank', (service: LanguageDetectorService) => service.rank('Hello world')]
  ])('%s() refuses to work before the module is initialised, even for a short text', (_method, call) => {
    expect(() => call(new LanguageDetectorService())).toThrow(/onModuleInit/);
  });
});
