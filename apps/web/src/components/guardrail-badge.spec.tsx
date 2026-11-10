import { render, screen } from '@testing-library/react';

import { GuardrailCodeEnum } from '@manuals/shared';

import { GuardrailBadge } from './guardrail-badge';

describe('GuardrailBadge (unit)', () => {
  it.each([
    [GuardrailCodeEnum.LOW_SCORE, 'Not found', /model was not called/],
    [GuardrailCodeEnum.UNKNOWN_CODE, 'Not found', /error code/],
    [GuardrailCodeEnum.NOT_IN_CONTEXT, 'Not found', /found no answer/],
    [GuardrailCodeEnum.CLARIFICATION, 'Needs clarification', /several manuals/],
    [GuardrailCodeEnum.HALLUCINATION_SUSPECTED, 'Possible hallucination', /check the sources/]
  ])('labels %s as "%s" and explains why on hover', (code, label, hint) => {
    render(<GuardrailBadge code={code} />);

    expect(screen.getByText(label)).toHaveAttribute('title', expect.stringMatching(hint));
  });
});
