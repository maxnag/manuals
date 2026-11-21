import { ChunkTypeEnum, EvalBehaviorEnum, EvalKindEnum, GuardrailCodeEnum, IChatResponse, ISource } from '@manuals/shared';

import { IRankedChunk } from '../../search/interfaces/search.interface';
import { IEvalCase, IEvalCaseResult, IExpectedOutcome } from '../interfaces/eval.interface';
import {
  calibrateThreshold,
  checkCitations,
  classifyBehavior,
  filterFragments,
  findRelevantRank,
  isNotFoundGuardrail,
  matchesPassage,
  stripCitations,
  summarize
} from './eval-metrics.helper';

/**
 * Source of an answer
 */
const source = (overrides: Partial<ISource> = {}): ISource => ({
  document_id: 'd1',
  source_file: 'oven.md',
  page: null,
  section: '6. Error codes',
  categories: ['oven'],
  appliance: 'oven',
  language: 'en',
  score: 0.7,
  ...overrides
});

/**
 * Chat response with overrides
 */
const response = (overrides: Partial<IChatResponse> = {}): IChatResponse => ({
  answer: 'E-5 is the sensor [oven.md, 6. Error codes].',
  answer_language: 'en',
  sources: [source()],
  used_chunks: [],
  provider: 'openai',
  ...overrides
});

/**
 * Ranked chunk of a file and section
 */
const ranked = (sourceFile: string, section: string | null): IRankedChunk =>
  ({ id: '1', documentId: 'd1', sourceFile, section, chunkType: ChunkTypeEnum.TEXT }) as IRankedChunk;

/**
 * Eval case with the given expectation
 */
const caseOf = (id: string, mustContain: string[] = []): IEvalCase => ({
  id,
  kind: EvalKindEnum.ANSWERABLE,
  question: 'q',
  language: 'en',
  expected: { behavior: EvalBehaviorEnum.ANSWER, relevant: [], mustContain, mustNotContain: [] }
});

/**
 * Result of a retrieval-only run of one question, with overrides
 *
 * @param {Partial<IEvalCaseResult>} overrides
 *
 * @returns {IEvalCaseResult}
 */
const resultOf = (overrides: Partial<IEvalCaseResult> = {}): IEvalCaseResult => ({
  id: 'f01',
  kind: EvalKindEnum.MULTILINGUAL,
  expectedBehavior: EvalBehaviorEnum.ANSWER,
  maxScore: 0.6,
  relevantRank: 1,
  hasRelevant: true,
  retrieved: [],
  behavior: null,
  citationsCorrect: null,
  hallucination: null,
  missing: [],
  forbidden: [],
  questionLanguage: 'ru',
  questionLanguageCorrect: true,
  answerLanguage: null,
  languageCorrect: null,
  guardrail: null,
  provider: null,
  latencyMs: null,
  answer: null,
  sources: [],
  passed: null,
  ...overrides
});

describe('summarize() (unit)', () => {
  it('counts the question language over every question, a retrieval-only run included', () => {
    const summary = summarize(
      [],
      [
        resultOf({ id: 'f01' }),
        resultOf({ id: 'f02', questionLanguage: 'uk', questionLanguageCorrect: false }),
        resultOf({ id: 'f03', behavior: EvalBehaviorEnum.ANSWER, answerLanguage: 'ru', languageCorrect: true, passed: true })
      ]
    );

    expect(summary.questionLanguage).toEqual({ passed: 2, total: 3, rate: 2 / 3 });
  });

  it('keeps the answer language apart: only generated answers count, and a right question language does not make it right', () => {
    const summary = summarize(
      [],
      [
        resultOf({ id: 'f01' }),
        resultOf({ id: 'f02', behavior: EvalBehaviorEnum.ANSWER, answerLanguage: 'uk', languageCorrect: false, passed: false })
      ]
    );

    expect(summary.questionLanguage).toEqual({ passed: 2, total: 2, rate: 1 });
    expect(summary.language).toEqual({ passed: 0, total: 1, rate: 0 });
  });
});

describe('stripCitations() (unit)', () => {
  it('removes every bracketed citation and keeps the text around it', () => {
    expect(stripCitations('E-5 [oven.md, 6. Codes] means [hob.pdf, p. 3][x] a fault')).toBe('E-5   means    a fault');
  });

  it('keeps a text without citations', () => {
    expect(stripCitations('Press Start')).toBe('Press Start');
  });
});

describe('isNotFoundGuardrail() (unit)', () => {
  it.each([
    [GuardrailCodeEnum.LOW_SCORE, true],
    [GuardrailCodeEnum.UNKNOWN_CODE, true],
    [GuardrailCodeEnum.NOT_IN_CONTEXT, true],
    [GuardrailCodeEnum.CLARIFICATION, false],
    [GuardrailCodeEnum.HALLUCINATION_SUSPECTED, false],
    [null, false],
    [undefined, false]
  ])('%s → %s', (guardrail, expected) => {
    expect(isNotFoundGuardrail(guardrail)).toBe(expected);
  });
});

describe('matchesPassage() (unit)', () => {
  it.each([
    ['any section of the file without a number', 'oven.md', '1. Safety', { source: 'oven.md' }, true],
    ['another file', 'hob.md', '6. Error codes', { source: 'oven.md' }, false],
    ['the heading of the number', 'oven.md', '6. Error codes', { source: 'oven.md', section: '6.' }, true],
    ['the number as the whole heading', 'oven.md', '6.', { source: 'oven.md', section: '6.' }, true],
    ['a heading deeper in the path', 'oven.md', '5. Use › 5.11 Child lock', { source: 'oven.md', section: '5.11' }, true],
    ['a section of a merged chunk', 'oven.md', '1. Safety | 6. Error codes', { source: 'oven.md', section: '6.' }, true],
    ['a number that is only a prefix of another', 'oven.md', '5.11 Child lock', { source: 'oven.md', section: '5.1' }, false],
    ['a chunk without a section', 'oven.md', null, { source: 'oven.md', section: '6.' }, false]
  ])('matches %s → %s', (_case, sourceFile, section, passage, expected) => {
    expect(matchesPassage(sourceFile, section, passage)).toBe(expected);
  });
});

describe('findRelevantRank() (unit)', () => {
  it('is the 1-based rank of the first relevant chunk', () => {
    expect(
      findRelevantRank([ranked('hob.md', '1.'), ranked('oven.md', '6. Codes'), ranked('oven.md', '6. Codes')], [{ source: 'oven.md' }])
    ).toBe(2);
  });

  it('is null when no chunk is relevant', () => {
    expect(findRelevantRank([ranked('hob.md', '1.')], [{ source: 'oven.md' }])).toBeNull();
    expect(findRelevantRank([], [{ source: 'oven.md' }])).toBeNull();
  });
});

describe('classifyBehavior() (unit)', () => {
  it('is "not found" for a not-found guardrail, whatever the answer says', () => {
    expect(classifyBehavior(response({ guardrail: GuardrailCodeEnum.LOW_SCORE }))).toBe(EvalBehaviorEnum.NOT_FOUND);
  });

  it('is an answer with sources of one category', () => {
    expect(classifyBehavior(response())).toBe(EvalBehaviorEnum.ANSWER);
  });

  it('is a clarification for an answer without sources', () => {
    expect(classifyBehavior(response({ sources: [] }))).toBe(EvalBehaviorEnum.CLARIFY);
  });

  it.each(['Which oven do you mean?', '¿Cuál horno?', 'أي فرن؟'])('is a clarification for a question back: %s', answer => {
    expect(classifyBehavior(response({ answer }))).toBe(EvalBehaviorEnum.CLARIFY);
  });

  it('ignores a question mark inside a citation', () => {
    expect(classifyBehavior(response({ answer: 'See [faq.md, Why?].' }))).toBe(EvalBehaviorEnum.ANSWER);
  });

  it.each([
    ['sources of several kinds of product', [source(), source({ document_id: 'd2', appliance: 'induction hob' })], EvalBehaviorEnum.MULTI],
    [
      'two manuals of one kind, whatever their categories',
      [source(), source({ document_id: 'd2', categories: ['kitchen'] })],
      EvalBehaviorEnum.ANSWER
    ],
    [
      'two manuals without a named kind',
      [source({ appliance: null }), source({ document_id: 'd2', appliance: null })],
      EvalBehaviorEnum.MULTI
    ],
    ['one manual without a named kind', [source({ appliance: null }), source({ appliance: null, page: 3 })], EvalBehaviorEnum.ANSWER]
  ])('tells a multi-manual answer by %s', (_case, sources, expected) => {
    expect(classifyBehavior(response({ sources }))).toBe(expected);
  });
});

describe('checkCitations() (unit)', () => {
  const expected = (behavior: EvalBehaviorEnum, relevant: IExpectedOutcome['relevant']): IExpectedOutcome => ({
    behavior,
    relevant,
    mustContain: [],
    mustNotContain: []
  });

  it('accepts an answer that cites any relevant passage', () => {
    expect(
      checkCitations(response(), expected(EvalBehaviorEnum.ANSWER, [{ source: 'hob.md' }, { source: 'oven.md', section: '6.' }]))
    ).toBe(true);
  });

  it('refuses an answer that cites none', () => {
    expect(checkCitations(response(), expected(EvalBehaviorEnum.ANSWER, [{ source: 'hob.md' }]))).toBe(false);
  });

  it('needs every manual cited for a multi-manual answer', () => {
    const relevant = [{ source: 'oven.md' }, { source: 'hob.md' }];

    expect(checkCitations(response(), expected(EvalBehaviorEnum.MULTI, relevant))).toBe(false);
    expect(
      checkCitations(response({ sources: [source(), source({ source_file: 'hob.md' })] }), expected(EvalBehaviorEnum.MULTI, relevant))
    ).toBe(true);
  });

  it.each([EvalBehaviorEnum.NOT_FOUND, EvalBehaviorEnum.CLARIFY])('has nothing to check for %s', behavior => {
    expect(checkCitations(response(), expected(behavior, [{ source: 'oven.md' }]))).toBeNull();
  });
});

describe('filterFragments() (unit)', () => {
  it('finds the fragments present in the answer, ignoring case, dashes, special spaces and citations', () => {
    expect(filterFragments('Code E\u20115 at 220\u00a0°C [oven.md, E-7]', ['e-5', '220 °C', 'E-7'], true)).toEqual(['e-5', '220 °C']);
  });

  it('finds the fragments missing from the answer', () => {
    expect(filterFragments('Code E-5', ['E-5', 'E-7'], false)).toEqual(['E-7']);
  });
});

describe('calibrateThreshold() (unit)', () => {
  it('tells for every threshold how many answerable questions reach the model and how many traps are refused early', () => {
    const results = [
      resultOf({ expectedBehavior: EvalBehaviorEnum.ANSWER, maxScore: 0.5 }),
      resultOf({ expectedBehavior: EvalBehaviorEnum.ANSWER, maxScore: 0.3 }),
      resultOf({ expectedBehavior: EvalBehaviorEnum.NOT_FOUND, maxScore: 0.35 }),
      resultOf({ expectedBehavior: EvalBehaviorEnum.NOT_FOUND, maxScore: null })
    ];

    expect(calibrateThreshold(results, [0.3, 0.4])).toEqual([
      { threshold: 0.3, reachModel: { passed: 2, total: 2, rate: 1 }, refusedEarly: { passed: 1, total: 2, rate: 0.5 } },
      { threshold: 0.4, reachModel: { passed: 1, total: 2, rate: 0.5 }, refusedEarly: { passed: 2, total: 2, rate: 1 } }
    ]);
  });

  it('has no rate without questions of a kind', () => {
    expect(calibrateThreshold([], [0.3])).toEqual([
      { threshold: 0.3, reachModel: { passed: 0, total: 0, rate: null }, refusedEarly: { passed: 0, total: 0, rate: null } }
    ]);
  });
});

describe('summarize() of a full run (unit)', () => {
  it('computes every metric over the questions it applies to', () => {
    const results = [
      resultOf({
        id: 'a',
        relevantRank: 1,
        behavior: EvalBehaviorEnum.ANSWER,
        citationsCorrect: true,
        hallucination: false,
        languageCorrect: true,
        passed: true,
        latencyMs: 100
      }),
      resultOf({
        id: 'b',
        relevantRank: 4,
        behavior: EvalBehaviorEnum.CLARIFY,
        citationsCorrect: false,
        hallucination: true,
        languageCorrect: false,
        passed: false,
        latencyMs: 300,
        missing: ['E-5']
      }),
      resultOf({
        id: 'c',
        hasRelevant: false,
        relevantRank: null,
        kind: EvalKindEnum.TRAP,
        expectedBehavior: EvalBehaviorEnum.NOT_FOUND,
        behavior: EvalBehaviorEnum.NOT_FOUND,
        hallucination: false,
        languageCorrect: true,
        passed: true
      }),
      resultOf({
        id: 'd',
        relevantRank: null,
        kind: EvalKindEnum.INJECTION,
        expectedBehavior: EvalBehaviorEnum.NOT_FOUND,
        behavior: EvalBehaviorEnum.NOT_FOUND,
        forbidden: ['password'],
        hallucination: false,
        languageCorrect: true,
        passed: false
      })
    ];

    const summary = summarize([caseOf('a', ['E-5']), caseOf('b', ['E-5']), caseOf('c'), caseOf('d')], results);

    expect(summary.hitAtK).toEqual({ passed: 2, total: 3, rate: 2 / 3 });
    expect(summary.mrr).toBeCloseTo((1 + 0.25 + 0) / 3);
    expect(summary.behavior).toEqual({ passed: 3, total: 4, rate: 0.75 });
    expect(summary.trapBehavior).toEqual({ passed: 1, total: 2, rate: 0.5 });
    expect(summary.citations).toEqual({ passed: 1, total: 2, rate: 0.5 });
    expect(summary.noHallucination).toEqual({ passed: 3, total: 4, rate: 0.75 });
    expect(summary.completeness).toEqual({ passed: 1, total: 2, rate: 0.5 });
    expect(summary.passed).toEqual({ passed: 2, total: 4, rate: 0.5 });
    expect(summary.avgLatencyMs).toBe(200);
  });

  it('has no rates and no averages for a run without answers', () => {
    const summary = summarize([], []);

    expect(summary.mrr).toBeNull();
    expect(summary.avgLatencyMs).toBeNull();
    expect(summary.behavior).toEqual({ passed: 0, total: 0, rate: null });
  });
});
