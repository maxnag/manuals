import { createMock } from '@golevelup/ts-jest';
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { ILanguageScore } from '../../language/interfaces/language-score.interface';
import { LanguageDetectorService } from '../../language/services/language-detector.service';
import { IWorkspaceProviders } from '../../providers/interfaces/workspace-providers.interface';
import { IQueryTranslation } from '../interfaces/query.interface';
import { SearchRepository } from '../repositories/search.repository';
import { QueryAnalyzerService } from './query-analyzer.service';
import { QueryTranslatorService } from './query-translator.service';

const WORKSPACE_ID = '00000000-0000-0000-0000-000000000001';

const PROVIDERS = createMock<IWorkspaceProviders>({ chat: [] });

describe('QueryAnalyzerService (unit)', () => {
  let moduleFixture: TestingModule;
  let service: QueryAnalyzerService;
  let languageDetectorService: LanguageDetectorService;
  let queryTranslatorService: QueryTranslatorService;
  let searchRepository: SearchRepository;

  /**
   * Sets the detector's ranking, the document languages and the translation answer
   */
  const given = (ranking: ILanguageScore[], documentLanguages: string[], translation: IQueryTranslation): jest.SpyInstance => {
    jest.spyOn(languageDetectorService, 'rank').mockReturnValue(ranking);
    jest.spyOn(searchRepository, 'findLanguages').mockResolvedValue(documentLanguages.map(language => ({ language, chunks: 1 })));

    return jest.spyOn(queryTranslatorService, 'translate').mockResolvedValue(translation);
  };

  beforeEach(async () => {
    moduleFixture = await Test.createTestingModule({
      providers: [
        QueryAnalyzerService,
        { provide: LanguageDetectorService, useValue: createMock<LanguageDetectorService>() },
        { provide: QueryTranslatorService, useValue: createMock<QueryTranslatorService>() },
        { provide: SearchRepository, useValue: createMock<SearchRepository>() }
      ]
    }).compile();

    service = moduleFixture.get(QueryAnalyzerService);
    languageDetectorService = moduleFixture.get(LanguageDetectorService);
    queryTranslatorService = moduleFixture.get(QueryTranslatorService);
    searchRepository = moduleFixture.get(SearchRepository);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await moduleFixture.close();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('analyze()', () => {
    it('does not translate a question in a document language', async () => {
      const translateSpy = given([{ language: 'ru', score: 0.83 }], ['uk', 'ru'], { sourceLanguage: null, translations: [] });

      await expect(
        service.analyze({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question: ' Сколько длится пиролиз? ' })
      ).resolves.toEqual({
        question: 'Сколько длится пиролиз?',
        language: 'ru',
        documentLanguages: ['uk', 'ru'],
        translations: [],
        queries: ['Сколько длится пиролиз?']
      });
      expect(translateSpy).toHaveBeenCalledWith('Сколько длится пиролиз?', [], PROVIDERS.chat);
    });

    it('translates a question in another language into the most frequent document languages and searches with all', async () => {
      const translations = [
        { language: 'uk', text: 'Як увімкнути захист від дітей?' },
        { language: 'ru', text: 'Как включить защиту от детей?' }
      ];
      const translateSpy = given([{ language: 'pl', score: 0.81 }], ['uk', 'ru', 'en', 'de'], { sourceLanguage: 'pl', translations });
      const question = 'Jak włączyć blokadę przed dziećmi na płycie indukcyjnej?';

      const analyzed = await service.analyze({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question });

      expect(translateSpy).toHaveBeenCalledWith(question, ['uk', 'ru'], PROVIDERS.chat);
      expect(analyzed).toMatchObject({ language: 'pl', translations, queries: [question, ...translations.map(item => item.text)] });
    });

    it('translates a question in a language only a stray chunk is written in: that language is not a document language', async () => {
      const translations = [{ language: 'ru', text: 'Как сбросить код ошибки на духовом шкафу?' }];
      const translateSpy = given([{ language: 'en', score: 0.9 }], [], { sourceLanguage: 'en', translations });
      const question = 'How do I reset the error code on the oven?';

      jest.spyOn(searchRepository, 'findLanguages').mockResolvedValue([
        { language: 'ru', chunks: 44 },
        { language: 'en', chunks: 1 }
      ]);

      const analyzed = await service.analyze({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question });

      expect(translateSpy).toHaveBeenCalledWith(question, ['ru'], PROVIDERS.chat);
      expect(analyzed).toMatchObject({ language: 'en', documentLanguages: ['ru'], queries: [question, translations[0]?.text] });
    });

    it('counts the document languages of the requested category only', async () => {
      const findSpy = given([{ language: 'ru', score: 0.83 }], ['en'], { sourceLanguage: null, translations: [] });

      await service.analyze({
        workspaceId: WORKSPACE_ID,
        providers: PROVIDERS,
        question: 'Как включить блокировку от детей?',
        categories: ['washing']
      });

      expect(jest.spyOn(searchRepository, 'findLanguages')).toHaveBeenCalledWith(WORKSPACE_ID, ['washing']);
      expect(findSpy).toHaveBeenCalledWith('Как включить блокировку от детей?', ['en'], PROVIDERS.chat);
    });

    it('lets the translation model correct the language of a short question ("E-5 piekarnik": lv → pl)', async () => {
      given([{ language: 'lv', score: 0.66 }], ['ru'], { sourceLanguage: 'pl', translations: [] });

      await expect(service.analyze({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question: 'E-5 piekarnik' })).resolves.toMatchObject({
        language: 'pl'
      });
    });

    it('keeps the detector on a full sentence: the model once took Belarusian for Ukrainian', async () => {
      given([{ language: 'be', score: 0.84 }], ['uk', 'ru'], { sourceLanguage: 'uk', translations: [] });

      await expect(
        service.analyze({
          workspaceId: WORKSPACE_ID,
          providers: PROVIDERS,
          question: 'Як уключыць блакіроўку ад дзяцей на пральнай машыне?'
        })
      ).resolves.toMatchObject({ language: 'be' });
    });

    it('breaks a near tie of a one-word question in favour of a document language without translating', async () => {
      const translateSpy = given(
        [
          { language: 'bg', score: 0.82 },
          { language: 'ru', score: 0.82 }
        ],
        ['uk', 'ru'],
        { sourceLanguage: null, translations: [] }
      );

      await expect(service.analyze({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question: 'пиролиз' })).resolves.toMatchObject({
        language: 'ru'
      });
      expect(translateSpy).toHaveBeenCalledWith('пиролиз', [], PROVIDERS.chat);
    });

    it('never breaks the tie of a full sentence towards the documents: a Russian question to Ukrainian manuals stays Russian', async () => {
      const question = 'На сколько часов можно отложить старт посудомойки?';
      const translateSpy = given(
        [
          { language: 'ru', score: 0.834 },
          { language: 'uk', score: 0.828 }
        ],
        ['uk'],
        { sourceLanguage: 'ru', translations: [{ language: 'uk', text: 'На скільки годин можна відкласти старт посудомийки?' }] }
      );

      await expect(service.analyze({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question })).resolves.toMatchObject({
        language: 'ru'
      });
      expect(translateSpy).toHaveBeenCalledWith(question, ['uk'], PROVIDERS.chat);
    });

    it('leaves the language unknown and does not translate a question without enough letters', async () => {
      const translateSpy = given([], ['ru'], { sourceLanguage: null, translations: [] });

      await expect(service.analyze({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question: 'E-5?' })).resolves.toMatchObject({
        language: null,
        queries: ['E-5?']
      });
      expect(translateSpy).toHaveBeenCalledWith('E-5?', [], PROVIDERS.chat);
    });

    it('does not translate when the workspace has no documents', async () => {
      const translateSpy = given([{ language: 'pl', score: 0.8 }], [], { sourceLanguage: null, translations: [] });

      await expect(service.analyze({ workspaceId: WORKSPACE_ID, providers: PROVIDERS, question: 'Czym jest RAG?' })).resolves.toMatchObject(
        { language: 'pl' }
      );
      expect(translateSpy).toHaveBeenCalledWith('Czym jest RAG?', [], PROVIDERS.chat);
    });
  });
});
