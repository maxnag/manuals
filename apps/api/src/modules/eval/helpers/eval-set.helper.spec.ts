import { EvalBehaviorEnum, EvalKindEnum } from '@manuals/shared';

import { parseEvalSet } from './eval-set.helper';

/**
 * Raw case of an eval set with overrides
 */
const rawCase = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'f1',
  kind: EvalKindEnum.ANSWERABLE,
  question: 'What does E-5 mean?',
  language: 'en',
  expected: { behavior: EvalBehaviorEnum.ANSWER, relevant: [{ source: 'oven.md', section: '6. Error codes' }], mustContain: ['E-5'] },
  ...overrides
});

describe('parseEvalSet (unit)', () => {
  it('reads a valid set and fills the lists a case leaves out', () => {
    const [evalCase] = parseEvalSet([rawCase({ expected: { behavior: EvalBehaviorEnum.NOT_FOUND } }), rawCase({ id: 'f2' })]);

    expect(evalCase?.expected).toEqual({ behavior: EvalBehaviorEnum.NOT_FOUND, relevant: [], mustContain: [], mustNotContain: [] });
  });

  it('keeps the optional category and note', () => {
    expect(parseEvalSet([rawCase({ category: 'oven', note: 'a trap' })])[0]).toMatchObject({ category: 'oven', note: 'a trap' });
  });

  it.each([
    ['an empty set', []],
    ['not a list', { id: 'f1' }],
    ['a case without an id', [rawCase({ id: '' })]],
    ['an unknown kind', [rawCase({ kind: 'easy' })]],
    ['a language that is not ISO 639-1', [rawCase({ language: 'eng' })]],
    ['an unknown behavior', [rawCase({ expected: { behavior: 'maybe' } })]],
    ['an empty required substring', [rawCase({ expected: { behavior: EvalBehaviorEnum.ANSWER, mustContain: [''] } })]],
    ['a relevant fragment without a source', [rawCase({ expected: { behavior: EvalBehaviorEnum.ANSWER, relevant: [{ source: '' }] } })]]
  ])('refuses %s', (_case, raw) => {
    expect(() => parseEvalSet(raw)).toThrow('Invalid eval set');
  });

  it('refuses two cases with the same id, saying why', () => {
    expect(() => parseEvalSet([rawCase(), rawCase()])).toThrow('question ids must be unique');
  });
});
