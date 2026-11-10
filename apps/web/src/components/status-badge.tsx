import type { ReactNode } from 'react';

import { DocumentStatusEnum } from '@manuals/shared';

/**
 * Label and colors of every processing state
 */
const STATUS_VIEW: Readonly<Record<DocumentStatusEnum, { readonly label: string; readonly className: string }>> = {
  [DocumentStatusEnum.PENDING]: { label: 'Queued', className: 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300' },
  [DocumentStatusEnum.PROCESSING]: {
    label: 'Processing…',
    className: 'animate-pulse bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200'
  },
  [DocumentStatusEnum.READY]: { label: 'Ready', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' },
  [DocumentStatusEnum.FAILED]: { label: 'Failed', className: 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200' }
};

/**
 * Processing state of a manual
 *
 * @param {{ status: DocumentStatusEnum }} props
 *
 * @returns {ReactNode}
 */
export const StatusBadge = ({ status }: Readonly<{ status: DocumentStatusEnum }>): ReactNode => {
  const { label, className } = STATUS_VIEW[status];

  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${className}`}>{label}</span>;
};
