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

  it('keeps the optional categories and note', () => {
    expect(parseEvalSet([rawCase({ categories: ['oven'], note: 'a trap' })])[0]).toMatchObject({ categories: ['oven'], note: 'a trap' });
  });

  it.each([
    ['an empty set', []],
    ['not a list', { id: 'f1' }],
    ['a case without an id', [rawCase({ id: '' })]],
    ['an unknown kind', [rawCase({ kind: 'easy' })]],
    ['a language that is not ISO 639-1', [rawCase({ language: 'eng' })]],
    ['an unknown behavior', [rawCase({ expected: { behavior: 'maybe' } })]],
    ['an empty required substring', [rawCase({ expected: { behavior: EvalBehaviorEnum.ANSWER, mustContain: [''] } })]],
    ['a relevant fragment without a source', [rawCase({ expected: { behavior: EvalBehaviorEnum.ANSWER, relevant: [{ source: '' }] } })]],
    ['an empty list of categories', [rawCase({ categories: [] })]],
    ['six categories', [rawCase({ categories: ['a', 'b', 'c', 'd', 'e', 'f'] })]],
    ['a category with the separator', [rawCase({ categories: ['oven, kitchen'] })]]
  ])('refuses %s', (_case, raw) => {
    expect(() => parseEvalSet(raw)).toThrow('Invalid eval set');
  });

  it.each([
    ['the old single category of a case', rawCase({ category: 'oven' }), 'category'],
    [
      'a misspelt field of the expectation',
      rawCase({ expected: { behavior: EvalBehaviorEnum.ANSWER, mustContains: ['E-5'] } }),
      'mustContains'
    ]
  ])('refuses %s instead of dropping it, naming the field', (_case, raw, field) => {
    expect(() => parseEvalSet([raw])).toThrow(`Unrecognized key: "${field}"`);
  });

  it('refuses two cases with the same id, saying why', () => {
    expect(() => parseEvalSet([rawCase(), rawCase()])).toThrow('question ids must be unique');
  });
});
