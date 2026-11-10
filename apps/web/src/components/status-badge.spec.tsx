import { render, screen } from '@testing-library/react';

import { DocumentStatusEnum } from '@manuals/shared';

import { StatusBadge } from './status-badge';

describe('StatusBadge (unit)', () => {
  it.each([
    [DocumentStatusEnum.PENDING, 'Queued'],
    [DocumentStatusEnum.PROCESSING, 'Processing…'],
    [DocumentStatusEnum.READY, 'Ready'],
    [DocumentStatusEnum.FAILED, 'Failed']
  ])('labels %s as "%s"', (status, label) => {
    render(<StatusBadge status={status} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
