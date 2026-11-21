import { NestFactory } from '@nestjs/core';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { DOCUMENT_CATEGORIES_MAX, IngestOutcomeEnum } from '@manuals/shared';

import { CLIModule } from './c-l-i.module';
import {
  CLI_DEFAULT_DIRECTORIES,
  CLI_PREVIEW_LENGTH,
  CLI_REPOSITORY_ROOT,
  DEFAULT_WORKSPACE_ID,
  INGEST_FORMAT_BY_EXTENSION
} from './constants';
import { splitCategories } from './helpers/category.helper';
import { fromCaller, withoutSeparator } from './helpers/cli.helper';
import { IIngestReport } from './modules/ingestion/interfaces/ingest.interface';
import { IngestionService } from './modules/ingestion/services/ingestion.service';

/**
 * Help text
 */
const USAGE = `Usage: pnpm ingest [-- options]

  --file <path>        file to ingest (repeatable)
  --dir <path>         directory with .pdf / .md files (repeatable); default: fixtures/manuals and storage
  --categories <list>  comma-separated categories of the files, e.g. "oven,kitchen" (1 to ${DOCUMENT_CATEGORIES_MAX});
                       override the frontmatter (required for PDFs)
  --title <title>      title override
  --workspace <uuid>   workspace (default: ${DEFAULT_WORKSPACE_ID})
  --languages <list>   comma-separated ISO 639-1 codes to keep, e.g. "uk,en"
  --dry-run            parse and chunk only: no embeddings, no database writes
  --force              re-embed every chunk, ignoring stored embeddings
  --show-chunks        print every chunk (with --dry-run)
  --help`;

/**
 * Supported files of the directories, sorted; a missing directory is skipped
 *
 * @param {string[]} directories
 *
 * @returns {Promise<string[]>}
 */
const listFiles = async (directories: readonly string[]): Promise<string[]> => {
  const files: string[] = [];

  for (const directory of directories) {
    const entries = await readdir(directory).catch(() => [] as string[]);

    files.push(
      ...entries
        .filter(entry => Object.hasOwn(INGEST_FORMAT_BY_EXTENSION, path.extname(entry).toLowerCase()))
        .sort((a, b) => a.localeCompare(b))
        .map(entry => path.join(directory, entry))
    );
  }

  return files;
};

/**
 * Prints the summary table and, on request, every chunk
 *
 * @param {IIngestReport[]} reports
 * @param {boolean} showChunks
 *
 * @returns {void}
 */
const printReports = (reports: readonly IIngestReport[], showChunks: boolean): void => {
  if (showChunks) {
    for (const report of reports) {
      for (const draft of report.drafts ?? []) {
        const pages = draft.pageFrom === null ? '' : ` p.${draft.pageFrom}-${draft.pageTo}`;

        console.log(
          `\n${report.sourceFile} #${draft.index} [${draft.language ?? '?'} ${draft.type} ${draft.tokenCount} tok${pages}] ${draft.section ?? ''}`
        );
        console.log(`  ${draft.content.slice(0, CLI_PREVIEW_LENGTH).replaceAll('\n', ' ⏎ ')}…`);
      }
    }
  }

  console.table(
    reports.map(report => ({
      file: report.sourceFile,
      outcome: report.outcome,
      chunks: report.chunks,
      tables: report.tableChunks,
      'tokens min/avg/max': `${report.tokens.min}/${report.tokens.avg}/${report.tokens.max}`,
      languages: report.languages.join(','),
      embedded: report.embedded,
      reused: report.reused,
      ms: report.durationMs,
      note: report.note ?? ''
    }))
  );
};

/**
 * Ingests the requested files one by one. A file the pipeline refuses is a FAILED row of the table and the run goes on;
 * a failure of the database or of the embedding provider stops the run after printing the files done so far
 *
 * @throws {Error} If a file cannot be read, or the database or the embedding provider fails
 *
 * @returns {Promise<number>} Process exit code
 */
const main = async (): Promise<number> => {
  const { values } = parseArgs({
    args: withoutSeparator(process.argv.slice(2)),
    options: {
      file: { type: 'string', multiple: true },
      dir: { type: 'string', multiple: true },
      categories: { type: 'string' },
      title: { type: 'string' },
      workspace: { type: 'string', default: DEFAULT_WORKSPACE_ID },
      languages: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      'show-chunks': { type: 'boolean', default: false },
      help: { type: 'boolean', default: false }
    }
  });

  if (values.help) {
    console.log(USAGE);

    return 0;
  }

  const categories = values.categories === undefined ? undefined : splitCategories(values.categories);

  if (categories?.length === 0) {
    console.error(`--categories names no category.\n\n${USAGE}`);

    return 1;
  }

  const explicitFiles = (values.file ?? []).map(fromCaller);
  const directories =
    values.dir?.map(fromCaller) ??
    (explicitFiles.length > 0 ? [] : CLI_DEFAULT_DIRECTORIES.map(directory => path.join(CLI_REPOSITORY_ROOT, directory)));
  const files = [...explicitFiles, ...(await listFiles(directories))];

  if (files.length === 0) {
    console.error(`No .pdf or .md files found.\n\n${USAGE}`);

    return 1;
  }

  const app = await NestFactory.createApplicationContext(CLIModule, { logger: ['log', 'warn', 'error'] });

  try {
    const ingestionService = app.get(IngestionService);
    const reports: IIngestReport[] = [];

    try {
      for (const filePath of files) {
        reports.push(
          await ingestionService.ingest({
            sourceFile: path.basename(filePath),
            content: await readFile(filePath),
            workspaceId: values.workspace,
            categories,
            title: values.title,
            languages: values.languages?.split(',').map(language => language.trim()),
            dryRun: values['dry-run'],
            force: values.force
          })
        );
      }
    } finally {
      if (reports.length > 0) {
        printReports(reports, values['show-chunks']);
      }
    }

    return reports.some(report => report.outcome === IngestOutcomeEnum.FAILED) ? 1 : 0;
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
