import { GuardrailCodeEnum } from '@manuals/shared';

import { IAnalyzedQuery } from './query.interface';
import { IRankedChunk } from './search.interface';

/**
 * Passages found for a question, and whether they can answer it
 */
export interface IRetrieval {
  /**
   * The question with its language and translations
   *
   * @var {IAnalyzedQuery}
   */
  readonly analyzed: IAnalyzedQuery;

  /**
   * Final top-k, best first; returned even when a guardrail fired, for diagnostics
   *
   * @var {IRankedChunk[]}
   */
  readonly chunks: readonly IRankedChunk[];

  /**
   * Best cosine similarity among all candidates; null when nothing was found
   *
   * @var {number | null}
   */
  readonly maxScore: number | null;

  /**
   * Set when the passages cannot answer the question: the best one is below the similarity threshold,
   * or the question names an error code none of them contains
   *
   * @var {GuardrailCodeEnum}
   */
  readonly guardrail?: GuardrailCodeEnum;
}
