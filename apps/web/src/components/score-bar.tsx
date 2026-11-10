import type { ReactNode } from 'react';

/**
 * Cosine similarity to the question as a bar and a number; the bar is clamped to 0–100%
 *
 * @param {{ score: number }} props
 *
 * @returns {ReactNode}
 */
export const ScoreBar = ({ score }: Readonly<{ score: number }>): ReactNode => (
  <span className="flex items-center gap-1.5" title="Cosine similarity to the question">
    <span className="h-1.5 w-16 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800">
      <span className="block h-full bg-emerald-500" style={{ width: `${Math.round(Math.max(0, Math.min(1, score)) * 100)}%` }} />
    </span>
    <span className="font-mono text-xs text-zinc-500">{score.toFixed(2)}</span>
  </span>
);
