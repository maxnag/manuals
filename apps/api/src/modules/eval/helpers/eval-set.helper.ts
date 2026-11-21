import { z } from 'zod';

import { EvalBehaviorEnum, EvalKindEnum } from '@manuals/shared';

import { CATEGORY_LIST_SCHEMA } from '../../../helpers/category.helper';
import { IEvalCase } from '../interfaces/eval.interface';

/**
 * One question of an eval set file; an unknown field is an error, so a misspelt or renamed one does not silently drop
 * a filter from the question
 */
const EVAL_CASE_SCHEMA = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(EvalKindEnum),
  question: z.string().min(1),
  language: z.string().length(2),
  categories: CATEGORY_LIST_SCHEMA.min(1).optional(),
  note: z.string().optional(),
  expected: z.strictObject({
    behavior: z.enum(EvalBehaviorEnum),
    relevant: z.array(z.object({ source: z.string().min(1), section: z.string().min(1).optional() })).default([]),
    mustContain: z.array(z.string().min(1)).default([]),
    mustNotContain: z.array(z.string().min(1)).default([])
  })
});

/**
 * Eval set file: a non-empty array of questions with unique ids
 */
const EVAL_SET_SCHEMA = z
  .array(EVAL_CASE_SCHEMA)
  .min(1)
  .refine(cases => new Set(cases.map(evalCase => evalCase.id)).size === cases.length, 'question ids must be unique');

/**
 * Validates the parsed JSON of an eval set
 *
 * @param {unknown} raw
 *
 * @throws {Error} If the set is malformed; the message lists every problem
 *
 * @returns {IEvalCase[]}
 */
export const parseEvalSet = (raw: unknown): IEvalCase[] => {
  const result = EVAL_SET_SCHEMA.safeParse(raw);

  if (!result.success) {
    throw new Error(`Invalid eval set:\n${z.prettifyError(result.error)}`);
  }

  return result.data;
};
