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

  it('refuses to work before the module is initialised', () => {
    expect(() => new LanguageDetectorService().detect('Hello world')).toThrow(/onModuleInit/);
  });
});
