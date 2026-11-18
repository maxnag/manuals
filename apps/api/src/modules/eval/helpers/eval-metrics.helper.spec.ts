import { EvalBehaviorEnum, EvalKindEnum } from '@manuals/shared';

import { IEvalCaseResult } from '../interfaces/eval.interface';
import { summarize } from './eval-metrics.helper';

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
