import { NestFactory } from '@nestjs/core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { CLIModule } from './c-l-i.module';
import {
  CLI_REPOSITORY_ROOT,
  DEFAULT_WORKSPACE_ID,
  EVAL_CALIBRATION_THRESHOLDS,
  EVAL_DEFAULT_SET,
  EVAL_RESULTS_DIRECTORY
} from './constants';
import { fromCaller, withoutSeparator } from './helpers/cli.helper';
import { calibrateThreshold, summarize } from './modules/eval/helpers/eval-metrics.helper';
import { parseEvalSet } from './modules/eval/helpers/eval-set.helper';
import { IEvalCaseResult, IEvalConfig, IEvalRate, IEvalRetrievedPassage } from './modules/eval/interfaces/eval.interface';
import { EvalService } from './modules/eval/services/eval.service';

/**
 * Help text
 */
const USAGE = `Usage: pnpm eval [-- options]

  --set <path>         eval set (default: ${EVAL_DEFAULT_SET})
  --workspace <uuid>   workspace (default: ${DEFAULT_WORKSPACE_ID})
  --only <ids>         comma-separated question ids, e.g. "f22,f24"
  --retrieval-only     analysis and search only: hit@k, MRR and the threshold table, no answers
  --help

Models and settings come from the environment, e.g.:
  EMBEDDING_MODEL=bge-m3 EMBEDDING_QUERY_INSTRUCTION= pnpm eval -- --retrieval-only
  CHAT_REASONING_EFFORT=low pnpm eval`;

/**
 * "91% (21/23)", or "—" when the check applies to no question
 *
 * @param {IEvalRate} rate
 *
 * @returns {string}
 */
const percent = (rate: IEvalRate): string => (rate.rate === null ? '—' : `${Math.round(rate.rate * 100)}% (${rate.passed}/${rate.total})`);

/**
 * "✓" / "✗" / "" for a check that does not apply
 *
 * @param {boolean | null} value
 *
 * @returns {string}
 */
const mark = (value: boolean | null): string => {
  if (value === null) {
    return '';
  }

  return value ? '✓' : '✗';
};

/**
 * One table row of a question
 *
 * @param {IEvalCaseResult} result
 *
 * @returns {Record<string, string | number>}
 */
const rowOf = (result: IEvalCaseResult): Record<string, string | number> => ({
  id: result.id,
  kind: result.kind,
  expected: result.expectedBehavior,
  got: result.behavior ?? '',
  rank: result.hasRelevant ? (result.relevantRank ?? '✗') : '',
  score: result.maxScore === null ? '' : result.maxScore.toFixed(3),
  cite: mark(result.citationsCorrect),
  'q lang': result.questionLanguage ?? '',
  lang: result.answerLanguage ?? '',
  note: [...result.missing.map(fragment => `-${fragment}`), ...result.forbidden.map(fragment => `+${fragment}`)].join(' '),
  s: result.latencyMs === null ? '' : (result.latencyMs / 1000).toFixed(1),
  ok: mark(result.passed)
});

/**
 * Whether the search of a question deserves a look: its relevant passage is missing from the top-k or is not the first
 *
 * @param {IEvalCaseResult} result
 *
 * @returns {boolean}
 */
const missed = (result: IEvalCaseResult): boolean => result.hasRelevant && result.relevantRank !== 1;

/**
 * One table row of a retrieved chunk
 *
 * @param {IEvalRetrievedPassage} passage
 *
 * @returns {Record<string, string | number>}
 */
const passageRowOf = (passage: IEvalRetrievedPassage): Record<string, string | number> => ({
  relevant: mark(passage.relevant),
  score: passage.score.toFixed(3),
  lang: passage.language ?? '',
  page: passage.page ?? '',
  section: passage.section ?? '',
  source: passage.source
});

/**
 * File name of a saved run: time, set and models, safe for any file system
 *
 * @param {string} setPath
 * @param {IEvalConfig} config
 * @param {boolean} retrievalOnly
 *
 * @returns {string}
 */
const resultFileName = (setPath: string, config: IEvalConfig, retrievalOnly: boolean): string => {
  const time = new Date().toISOString().replaceAll(/[:.]/g, '-');
  const chat = retrievalOnly ? 'retrieval' : `${config.chat[0] ?? 'none'}-${config.reasoningEffort}`;

  return `${time}-${path.parse(setPath).name}-${config.embedding}-${chat}`.replaceAll(/[^\w.@-]+/g, '_') + '.json';
};

/**
 * Runs the eval set and saves the results
 *
 * @returns {Promise<number>} Process exit code
 */
const main = async (): Promise<number> => {
  const { values } = parseArgs({
    args: withoutSeparator(process.argv.slice(2)),
    options: {
      set: { type: 'string', default: path.join(CLI_REPOSITORY_ROOT, EVAL_DEFAULT_SET) },
      workspace: { type: 'string', default: DEFAULT_WORKSPACE_ID },
      only: { type: 'string' },
      'retrieval-only': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false }
    }
  });

  if (values.help) {
    console.log(USAGE);

    return 0;
  }

  const setPath = fromCaller(values.set);
  const only = values.only?.split(',').map(id => id.trim());
  const cases = parseEvalSet(JSON.parse(await readFile(setPath, 'utf8'))).filter(evalCase => only?.includes(evalCase.id) ?? true);
  const retrievalOnly = values['retrieval-only'];
  const app = await NestFactory.createApplicationContext(CLIModule, { logger: ['warn', 'error'] });

  try {
    const evalService = app.get(EvalService);
    const config = await evalService.describeConfig(values.workspace);
    const results: IEvalCaseResult[] = [];

    console.log(`${cases.length} questions from ${path.relative(CLI_REPOSITORY_ROOT, setPath)}`, config);

    for (const evalCase of cases) {
      const result = await evalService.evaluate(evalCase, { workspaceId: values.workspace, retrievalOnly });
      const row = rowOf(result);

      results.push(result);
      console.log(`${row.id} ${row.expected} → ${row.got || '·'} rank ${row.rank || '—'} score ${row.score} ${row.ok}`);
    }

    const summary = summarize(cases, results);
    const calibration = calibrateThreshold(results, EVAL_CALIBRATION_THRESHOLDS);

    console.table(results.map(rowOf));

    for (const result of results.filter(missed)) {
      console.log(`${result.id}: top-${result.retrieved.length} without the relevant passage in the first place`);
      console.table(result.retrieved.map(passageRowOf));
    }

    console.table({
      'hit@k': percent(summary.hitAtK),
      MRR: summary.mrr?.toFixed(3) ?? '—',
      'question language': percent(summary.questionLanguage),
      ...(retrievalOnly
        ? {}
        : {
            behaviour: percent(summary.behavior),
            'traps behaviour': percent(summary.trapBehavior),
            citations: percent(summary.citations),
            'no hallucination': percent(summary.noHallucination),
            completeness: percent(summary.completeness),
            'answer language': percent(summary.language),
            'all checks': percent(summary.passed),
            'avg latency, s': summary.avgLatencyMs === null ? '—' : (summary.avgLatencyMs / 1000).toFixed(1)
          })
    });
    console.table(
      calibration.map(point => ({
        threshold: point.threshold,
        'need model, reach it': percent(point.reachModel),
        'not found, refused early': percent(point.refusedEarly)
      }))
    );

    const resultsDirectory = path.join(CLI_REPOSITORY_ROOT, EVAL_RESULTS_DIRECTORY);
    const resultPath = path.join(resultsDirectory, resultFileName(setPath, config, retrievalOnly));

    await mkdir(resultsDirectory, { recursive: true });
    await writeFile(
      resultPath,
      `${JSON.stringify({ createdAt: new Date().toISOString(), set: path.relative(CLI_REPOSITORY_ROOT, setPath), retrievalOnly, config, summary, calibration, results }, null, 2)}\n`
    );
    console.log(`Saved ${path.relative(CLI_REPOSITORY_ROOT, resultPath)}`);

    return 0;
  } finally {
    await app.close();
  }
};

main()
  .then(code => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
