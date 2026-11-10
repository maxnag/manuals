import type { ReactNode } from 'react';

import { GuardrailCodeEnum } from '@manuals/shared';

/**
 * Label, explanation and colours of every guardrail
 */
const GUARDRAIL_VIEW: Readonly<Record<GuardrailCodeEnum, { readonly label: string; readonly hint: string; readonly className: string }>> = {
  [GuardrailCodeEnum.LOW_SCORE]: {
    label: 'Not found',
    hint: 'No fragment is similar enough to the question — the model was not called',
    className: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
  },
  [GuardrailCodeEnum.UNKNOWN_CODE]: {
    label: 'Not found',
    hint: 'The error code from the question is not in the manuals — the model was not called',
    className: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
  },
  [GuardrailCodeEnum.NOT_IN_CONTEXT]: {
    label: 'Not found',
    hint: 'The model found no answer in the retrieved fragments',
    className: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
  },
  [GuardrailCodeEnum.CLARIFICATION]: {
    label: 'Needs clarification',
    hint: 'The question fits several manuals — say which one you mean',
    className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
  },
  [GuardrailCodeEnum.HALLUCINATION_SUSPECTED]: {
    label: 'Possible hallucination',
    hint: 'The answer cites codes, numbers or fragments that are not in the context — check the sources',
    className: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200'
  }
};

/**
 * Why an answer was shaped by a guardrail, with the reason on hover
 *
 * @param {{ code: GuardrailCodeEnum }} props
 *
 * @returns {ReactNode}
 */
export const GuardrailBadge = ({ code }: Readonly<{ code: GuardrailCodeEnum }>): ReactNode => {
  const { label, hint, className } = GUARDRAIL_VIEW[code];

  return (
    <span title={hint} className={`cursor-help rounded px-2 py-0.5 text-xs font-medium ${className}`}>
      {label}
    </span>
  );
};
