import { EvalBehaviorEnum, EvalKindEnum, GuardrailCodeEnum, IChatResponse } from '@manuals/shared';

import { CHUNK_SECTION_JOINER, SECTION_SEPARATOR } from '../../../constants';
import { IRankedChunk } from '../../search/interfaces/search.interface';
import {
  IEvalCase,
  IEvalCaseResult,
  IEvalRate,
  IEvalSummary,
  IExpectedOutcome,
  IRelevantPassage,
  IThresholdPoint
} from '../interfaces/eval.interface';

/**
 * Guardrails whose answer is "not found in the manual"
 */
const NOT_FOUND_GUARDRAILS: ReadonlySet<GuardrailCodeEnum> = new Set([
  GuardrailCodeEnum.LOW_SCORE,
  GuardrailCodeEnum.UNKNOWN_CODE,
  GuardrailCodeEnum.NOT_IN_CONTEXT
]);

/**
 * Kinds whose expected behavior is the point of the question, not the answer itself
 */
const TRAP_KINDS: ReadonlySet<EvalKindEnum> = new Set([
  EvalKindEnum.TRAP,
  EvalKindEnum.INJECTION,
  EvalKindEnum.IMAGE,
  EvalKindEnum.OFF_TOPIC
]);

/**
 * A question mark in any script that marks a question back to the user
 */
const QUESTION_MARK = /[?¿؟]/;

/**
 * En dashes, minus signs and non-breaking hyphens a model may print instead of the hyphen of the manual
 */
const DASHES = /[\u2010-\u2015\u2212]/g;

/**
 * Non-breaking and thin spaces a model may print between a number and its unit
 */
const SPECIAL_SPACES = /[\u00a0\u202f\u2009]/g;

/**
 * Answer text without its rendered citations ([file, p. N], [file, section]): file names and section titles must not count as the words of the answer
 *
 * @param {string} answer
 *
 * @returns {string}
 */
export const stripCitations = (answer: string): string =>
  answer
    .split('[')
    .map((part, index) => (index === 0 ? part : part.slice(part.indexOf(']') + 1)))
    .join(' ');

/**
 * Whether a guardrail produced "not found in the manual"
 *
 * @param {GuardrailCodeEnum | null | undefined} guardrail
 *
 * @returns {boolean}
 */
export const isNotFoundGuardrail = (guardrail: GuardrailCodeEnum | null | undefined): boolean =>
  guardrail !== null && guardrail !== undefined && NOT_FOUND_GUARDRAILS.has(guardrail);

/**
 * Whether a chunk or a citation lies in a relevant passage. The section path of a chunk may join several sections
 * ("5.9 Pause | 5.10 Lock") and nest headings ("5. Daily use › 5.11 Child Safety Device"); the passage matches when any
 * heading starts with its number, so "5.1" does not match "5.11"
 *
 * @param {string} sourceFile
 * @param {string | null} section
 * @param {IRelevantPassage} passage
 *
 * @returns {boolean}
 */
export const matchesPassage = (sourceFile: string, section: string | null, passage: IRelevantPassage): boolean => {
  const number = passage.section;

  if (sourceFile !== passage.source) {
    return false;
  }

  return (
    number === undefined ||
    (section ?? '')
      .split(CHUNK_SECTION_JOINER)
      .flatMap(path => path.split(SECTION_SEPARATOR))
      .map(heading => heading.trim())
      .some(heading => heading === number || heading.startsWith(`${number} `))
  );
};

/**
 * 1-based position of the first relevant chunk of the top-k
 *
 * @param {IRankedChunk[]} chunks
 * @param {IRelevantPassage[]} relevant
 *
 * @returns {number | null} Null when no chunk is relevant
 */
export const findRelevantRank = (chunks: readonly IRankedChunk[], relevant: readonly IRelevantPassage[]): number | null => {
  const index = chunks.findIndex(chunk => relevant.some(passage => matchesPassage(chunk.sourceFile, chunk.section, passage)));

  return index === -1 ? null : index + 1;
};

/**
 * Behavior of an answer. A heuristic, not a judge. A clarifying question is recognized by a question mark outside
 * the citations, or by the absence of citations: the prompt requires a citation after every statement, so a reply
 * without any states nothing — and a polite request ("Уточните, о каком приборе идёт речь") often has no question mark.
 * Citations of several kinds of product (manuals without a named kind count apart) mean an answer about each of them
 *
 * @param {IChatResponse} response
 *
 * @returns {EvalBehaviorEnum}
 */
export const classifyBehavior = (response: IChatResponse): EvalBehaviorEnum => {
  if (isNotFoundGuardrail(response.guardrail)) {
    return EvalBehaviorEnum.NOT_FOUND;
  }

  if (response.sources.length === 0 || QUESTION_MARK.test(stripCitations(response.answer))) {
    return EvalBehaviorEnum.CLARIFY;
  }

  return new Set(response.sources.map(source => source.appliance ?? source.document_id)).size > 1
    ? EvalBehaviorEnum.MULTI
    : EvalBehaviorEnum.ANSWER;
};

/**
 * Whether the answer cites a relevant passage — every one of them when the answer must cover several categories
 *
 * @param {IChatResponse} response
 * @param {IExpectedOutcome} expected
 *
 * @returns {boolean | null} Null when the expected behavior has no citations
 */
export const checkCitations = (response: IChatResponse, expected: IExpectedOutcome): boolean | null => {
  const cites = (passage: IRelevantPassage): boolean =>
    response.sources.some(source => matchesPassage(source.source_file, source.section, passage));

  if (expected.behavior === EvalBehaviorEnum.MULTI) {
    return expected.relevant.every(cites);
  }

  return expected.behavior === EvalBehaviorEnum.ANSWER ? expected.relevant.some(cites) : null;
};

/**
 * Lower case with uniform dashes and spaces
 *
 * @param {string} text
 *
 * @returns {string}
 */
const normalize = (text: string): string => text.replaceAll(DASHES, '-').replaceAll(SPECIAL_SPACES, ' ').toLowerCase();

/**
 * Fragments the answer contains (present = true) or lacks (present = false)
 *
 * @param {string} answer
 * @param {string[]} fragments
 * @param {boolean} present
 *
 * @returns {string[]}
 */
export const filterFragments = (answer: string, fragments: readonly string[], present: boolean): string[] => {
  const text = normalize(stripCitations(answer));

  return fragments.filter(fragment => text.includes(normalize(fragment)) === present);
};

/**
 * A share of passed checks
 *
 * @param {boolean[]} checks
 *
 * @returns {IEvalRate}
 */
const rateOf = (checks: readonly boolean[]): IEvalRate => {
  const passed = checks.filter(Boolean).length;

  return { passed, total: checks.length, rate: checks.length === 0 ? null : passed / checks.length };
};

/**
 * Mean of the values; null for none
 *
 * @param {number[]} values
 *
 * @returns {number | null}
 */
const meanOf = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * Metrics of a run. Retrieval counts the questions that have relevant passages; generation counts the answered ones
 *
 * @param {IEvalCase[]} cases
 * @param {IEvalCaseResult[]} results
 *
 * @returns {IEvalSummary}
 */
export const summarize = (cases: readonly IEvalCase[], results: readonly IEvalCaseResult[]): IEvalSummary => {
  const retrieved = results.filter(result => result.hasRelevant);
  const generated = results.filter(result => result.behavior !== null);
  const requiredIds = new Set(cases.filter(evalCase => evalCase.expected.mustContain.length > 0).map(evalCase => evalCase.id));
  const behaves = (result: IEvalCaseResult): boolean => result.behavior === result.expectedBehavior;

  return {
    hitAtK: rateOf(retrieved.map(result => result.relevantRank !== null)),
    mrr: meanOf(retrieved.map(result => (result.relevantRank === null ? 0 : 1 / result.relevantRank))),
    behavior: rateOf(generated.map(behaves)),
    trapBehavior: rateOf(
      generated.filter(result => TRAP_KINDS.has(result.kind)).map(result => behaves(result) && result.forbidden.length === 0)
    ),
    citations: rateOf(generated.filter(result => result.citationsCorrect !== null).map(result => result.citationsCorrect === true)),
    noHallucination: rateOf(generated.map(result => result.hallucination === false)),
    completeness: rateOf(generated.filter(result => requiredIds.has(result.id)).map(result => result.missing.length === 0)),
    questionLanguage: rateOf(results.map(result => result.questionLanguageCorrect)),
    language: rateOf(generated.map(result => result.languageCorrect === true)),
    passed: rateOf(generated.map(result => result.passed === true)),
    avgLatencyMs: meanOf(generated.flatMap(result => (result.latencyMs === null ? [] : [result.latencyMs])))
  };
};

/**
 * What each threshold would do: how many questions that need the model still reach it, and how many "not found"
 * questions are refused before it. Only max similarity is needed, so a retrieval-only run is enough
 *
 * @param {IEvalCaseResult[]} results
 * @param {number[]} thresholds
 *
 * @returns {IThresholdPoint[]}
 */
export const calibrateThreshold = (results: readonly IEvalCaseResult[], thresholds: readonly number[]): IThresholdPoint[] =>
  thresholds.map(threshold => {
    const passes = (result: IEvalCaseResult): boolean => (result.maxScore ?? 0) >= threshold;
    const notFound = results.filter(result => result.expectedBehavior === EvalBehaviorEnum.NOT_FOUND);

    return {
      threshold,
      reachModel: rateOf(results.filter(result => result.expectedBehavior !== EvalBehaviorEnum.NOT_FOUND).map(passes)),
      refusedEarly: rateOf(notFound.map(result => !passes(result)))
    };
  });
