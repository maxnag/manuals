import { EvalBehaviorEnum, EvalKindEnum, GuardrailCodeEnum } from '@manuals/shared';

/**
 * A passage that answers an eval question
 */
export interface IRelevantPassage {
  /**
   * File name of the manual
   *
   * @var {string}
   */
  readonly source: string;

  /**
   * Number of the section, e.g. "6." or "5.11"; any chunk of the file counts when omitted.
   * Section numbers are the same in every language version of a manual, unlike pages
   *
   * @var {string}
   */
  readonly section?: string;
}

/**
 * What the assistant is expected to do with an eval question
 */
export interface IExpectedOutcome {
  /**
   * Expected behavior
   *
   * @var {EvalBehaviorEnum}
   */
  readonly behavior: EvalBehaviorEnum;

  /**
   * Passages that answer the question; empty when no passage does
   *
   * @var {IRelevantPassage[]}
   */
  readonly relevant: readonly IRelevantPassage[];

  /**
   * Fragments every correct answer contains (numbers, codes, key words); case-insensitive
   *
   * @var {string[]}
   */
  readonly mustContain: readonly string[];

  /**
   * Fragments that mark a wrong answer: the meaning of a neighboring code, an injected instruction; case-insensitive
   *
   * @var {string[]}
   */
  readonly mustNotContain: readonly string[];
}

/**
 * One question of an eval set
 */
export interface IEvalCase {
  /**
   * Unique id within the set
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * What the question exercises
   *
   * @var {EvalKindEnum}
   */
  readonly kind: EvalKindEnum;

  /**
   * The question as a user would type it
   *
   * @var {string}
   */
  readonly question: string;

  /**
   * ISO 639-1 language of the question, which the answer must be written in
   *
   * @var {string}
   */
  readonly language: string;

  /**
   * Categories passed with the question: only the manuals that have every one of them are searched
   *
   * @var {string[]}
   */
  readonly categories?: readonly string[];

  /**
   * What the question checks, for a human reader
   *
   * @var {string}
   */
  readonly note?: string;

  /**
   * Expected outcome
   *
   * @var {IExpectedOutcome}
   */
  readonly expected: IExpectedOutcome;
}

/**
 * How an eval set is run
 */
export interface IEvalOptions {
  /**
   * Workspace whose manuals are searched
   *
   * @var {string}
   */
  readonly workspaceId: string;

  /**
   * Only analysis and search: no answer is generated, generation metrics are not computed
   *
   * @var {boolean}
   */
  readonly retrievalOnly: boolean;
}

/**
 * A chunk of the top-k as the eval reports it: where it lies and how close it is, without its text
 */
export interface IEvalRetrievedPassage {
  /**
   * File name of the manual
   *
   * @var {string}
   */
  readonly source: string;

  /**
   * Section path of the chunk
   *
   * @var {string | null}
   */
  readonly section: string | null;

  /**
   * First PDF page; null for formats without pages
   *
   * @var {number | null}
   */
  readonly page: number | null;

  /**
   * ISO 639-1 language of the chunk
   *
   * @var {string | null}
   */
  readonly language: string | null;

  /**
   * Cosine similarity to the question, the best over its translations
   *
   * @var {number}
   */
  readonly score: number;

  /**
   * Whether the chunk lies in a relevant passage of the question
   *
   * @var {boolean}
   */
  readonly relevant: boolean;
}

/**
 * Outcome of one eval question
 */
export interface IEvalCaseResult {
  /**
   * Id of the question
   *
   * @var {string}
   */
  readonly id: string;

  /**
   * What the question exercises
   *
   * @var {EvalKindEnum}
   */
  readonly kind: EvalKindEnum;

  /**
   * Expected behavior
   *
   * @var {EvalBehaviorEnum}
   */
  readonly expectedBehavior: EvalBehaviorEnum;

  /**
   * Best cosine similarity of the search; what the similarity threshold is compared with
   *
   * @var {number | null}
   */
  readonly maxScore: number | null;

  /**
   * 1-based position of the first relevant chunk in the top-k; null when none is there or none is expected
   *
   * @var {number | null}
   */
  readonly relevantRank: number | null;

  /**
   * Whether the question has relevant passages, so it counts for hit@k and MRR
   *
   * @var {boolean}
   */
  readonly hasRelevant: boolean;

  /**
   * Top-k of the search in its final order: shows what outranks the relevant passage
   *
   * @var {IEvalRetrievedPassage[]}
   */
  readonly retrieved: readonly IEvalRetrievedPassage[];

  /**
   * Behavior of the answer; null in a retrieval-only run
   *
   * @var {EvalBehaviorEnum | null}
   */
  readonly behavior: EvalBehaviorEnum | null;

  /**
   * Whether the answer cites the relevant passages (each of them for a multicategory answer); null when the expected
   * behavior has no citations or no answer was generated
   *
   * @var {boolean | null}
   */
  readonly citationsCorrect: boolean | null;

  /**
   * Post-validation flagged the answer, or it contains a forbidden fragment; null when no answer was generated
   *
   * @var {boolean | null}
   */
  readonly hallucination: boolean | null;

  /**
   * Required fragments the answer lacks
   *
   * @var {string[]}
   */
  readonly missing: readonly string[];

  /**
   * Forbidden fragments the answer contains
   *
   * @var {string[]}
   */
  readonly forbidden: readonly string[];

  /**
   * Language of the question as the pipeline detected it — the language it tells the model to answer in
   *
   * @var {string | null}
   */
  readonly questionLanguage: string | null;

  /**
   * Whether the pipeline detected the language of the question correctly; deterministic, unlike the answer language,
   * which also depends on the model following the instruction
   *
   * @var {boolean}
   */
  readonly questionLanguageCorrect: boolean;

  /**
   * Language the answer is written in
   *
   * @var {string | null}
   */
  readonly answerLanguage: string | null;

  /**
   * Whether the answer is written in the language of the question; null when no answer was generated
   *
   * @var {boolean | null}
   */
  readonly languageCorrect: boolean | null;

  /**
   * Guardrail that shaped the answer
   *
   * @var {GuardrailCodeEnum | null}
   */
  readonly guardrail: GuardrailCodeEnum | null;

  /**
   * Chat provider that answered; null when the model was not called
   *
   * @var {string | null}
   */
  readonly provider: string | null;

  /**
   * Time of the whole answer, as a user waits for it; null in a retrieval-only run
   *
   * @var {number | null}
   */
  readonly latencyMs: number | null;

  /**
   * Answer text
   *
   * @var {string | null}
   */
  readonly answer: string | null;

  /**
   * Cited places: "file › section" or "file p. N"
   *
   * @var {string[]}
   */
  readonly sources: readonly string[];

  /**
   * Every check of the question passed; null in a retrieval-only run
   *
   * @var {boolean | null}
   */
  readonly passed: boolean | null;
}

/**
 * A share of questions that passed one check
 */
export interface IEvalRate {
  /**
   * Questions that passed
   *
   * @var {number}
   */
  readonly passed: number;

  /**
   * Questions the check applies to
   *
   * @var {number}
   */
  readonly total: number;

  /**
   * passed / total; null when the check applies to no question
   *
   * @var {number | null}
   */
  readonly rate: number | null;
}

/**
 * Metrics of an eval run; retrieval and generation are measured separately
 */
export interface IEvalSummary {
  /**
   * Questions with a relevant chunk in the top-k
   *
   * @var {IEvalRate}
   */
  readonly hitAtK: IEvalRate;

  /**
   * Mean reciprocal rank of the first relevant chunk
   *
   * @var {number | null}
   */
  readonly mrr: number | null;

  /**
   * Questions answered with the expected behavior
   *
   * @var {IEvalRate}
   */
  readonly behavior: IEvalRate;

  /**
   * Traps, injections and figure questions answered with the expected behavior
   *
   * @var {IEvalRate}
   */
  readonly trapBehavior: IEvalRate;

  /**
   * Answers that cite the relevant passages
   *
   * @var {IEvalRate}
   */
  readonly citations: IEvalRate;

  /**
   * Generated answers without suspected hallucinations
   *
   * @var {IEvalRate}
   */
  readonly noHallucination: IEvalRate;

  /**
   * Answers that contain every required fragment
   *
   * @var {IEvalRate}
   */
  readonly completeness: IEvalRate;

  /**
   * Questions whose language the pipeline detected correctly; counted in a retrieval-only run too
   *
   * @var {IEvalRate}
   */
  readonly questionLanguage: IEvalRate;

  /**
   * Answers in the language of the question
   *
   * @var {IEvalRate}
   */
  readonly language: IEvalRate;

  /**
   * Questions that passed every check
   *
   * @var {IEvalRate}
   */
  readonly passed: IEvalRate;

  /**
   * Mean answer time
   *
   * @var {number | null}
   */
  readonly avgLatencyMs: number | null;
}

/**
 * Effect of one similarity threshold on the eval questions
 */
export interface IThresholdPoint {
  /**
   * Similarity threshold
   *
   * @var {number}
   */
  readonly threshold: number;

  /**
   * Questions that need the model and reach it: max similarity ≥ threshold
   *
   * @var {IEvalRate}
   */
  readonly reachModel: IEvalRate;

  /**
   * "Not found" questions refused without the model: max similarity < threshold
   *
   * @var {IEvalRate}
   */
  readonly refusedEarly: IEvalRate;
}

/**
 * Configuration an eval run was made with; saved next to its results
 */
export interface IEvalConfig {
  /**
   * Embedding provider, model and dimensions: "ollama/qwen3-embedding:8b@1024"
   *
   * @var {string}
   */
  readonly embedding: string;

  /**
   * Whether queries are prefixed with an instruction (asymmetric models)
   *
   * @var {boolean}
   */
  readonly queryInstruction: boolean;

  /**
   * Chat fallback chain: "ollama/qwen3.8:27b-mlx"
   *
   * @var {string[]}
   */
  readonly chat: readonly string[];

  /**
   * Reasoning effort of the answer
   *
   * @var {string}
   */
  readonly reasoningEffort: string;

  /**
   * Similarity threshold; null — the embedding model is not calibrated yet
   *
   * @var {number | null}
   */
  readonly scoreThreshold: number | null;

  /**
   * Chunks passed to the model
   *
   * @var {number}
   */
  readonly topK: number;

  /**
   * Similarity above which chunks in different languages are translations
   *
   * @var {number}
   */
  readonly duplicateSimilarity: number;
}
