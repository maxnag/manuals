/**
 * One version for the whole monorepo: the root package.json and every workspace package carry the same "x.y.z",
 * and the deploy tag is "v" + that version. Executed by Node's built-in TypeScript type stripping without a build step:
 * `node scripts/version.mts <check | release [--minor | --major] [--dry-run]>`.
 *
 * The version is raised on release, not on every commit: a per-commit bump changes the same lines in every commit
 * (a conflict on every merge or rebase) and cannot tell an amend from a new commit.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Repository root: this script lives in its scripts/ folder
 */
const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '..');

/**
 * Every package.json of the workspace, relative to the repository root
 */
const PACKAGE_FILES = ['package.json', 'apps/api/package.json', 'apps/web/package.json', 'packages/shared/package.json'];

/**
 * The only branch a release is cut from
 */
const RELEASE_BRANCH = 'main';

/**
 * Option of the release command that prints the next version and every reason the release would stop, changing nothing
 */
const DRY_RUN_FLAG = '--dry-run';

/**
 * Options of the release command that raise the minor or the major part instead of the patch
 */
const PART_FLAGS: Readonly<Record<string, ReleasePartType>> = { '--minor': 'minor', '--major': 'major' };

/**
 * Semantic version without a pre-release or build part: "major.minor.patch"
 */
const VERSION_FORMAT = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * Indentation of package.json. With it JSON.stringify prints exactly what Prettier prints: Prettier formats
 * package.json with its json-stringify parser
 */
const JSON_INDENT = 2;

/**
 * Help printed for an unknown command
 */
const USAGE = `Usage: node scripts/version.mts <check | release [--minor | --major] [${DRY_RUN_FLAG}]>
  check      every package.json in the git index (what is about to be committed) has the same version
  release    on a clean ${RELEASE_BRANCH}: raises the version of every package.json, commits "chore(release): vX.Y.Z"
             and tags it vX.Y.Z; deploy with git push --follow-tags
  --minor    raises the minor part for a new feature: 0.1.7 → 0.2.0 (by default the patch part: 0.1.7 → 0.1.8)
  --major    raises the major part for a breaking change: 0.2.3 → 1.0.0
  ${DRY_RUN_FLAG}  prints the next version and every reason the release would stop; changes nothing`;

/**
 * Part of the version a release raises; the parts after it start again from 0
 */
type ReleasePartType = 'major' | 'minor' | 'patch';

/**
 * What the release command was asked to do
 */
interface IReleaseOptions {
  /**
   * Part of the version to raise
   *
   * @var {ReleasePartType}
   */
  readonly part: ReleasePartType;

  /**
   * Only print the next version and what would stop the release
   *
   * @var {boolean}
   */
  readonly dryRun: boolean;
}

/**
 * The part of package.json this script reads; every other field is written back unchanged
 */
interface IPackageManifest {
  /**
   * Version "major.minor.patch"; not trusted until checked
   *
   * @var {unknown}
   */
  readonly version?: unknown;
}

/**
 * A package.json and the version it carries
 */
interface IFileVersion {
  /**
   * Path relative to the repository root
   *
   * @var {string}
   */
  readonly file: string;

  /**
   * Version as read, not checked yet
   *
   * @var {unknown}
   */
  readonly version: unknown;
}

/**
 * Runs git in the repository root. The git of the PATH is meant: the script runs on the developer's machine, in git
 * hooks and in CI, where git lives in different places
 *
 * @param {readonly string[]} args
 * @param {boolean} shown Show the output of git and of its hooks instead of returning it
 *
 * @throws {Error} If git exits with a non-zero code
 *
 * @returns {string} Trimmed output; empty when shown
 */
const git = (args: readonly string[], shown = false): string => {
  // eslint-disable-next-line sonarjs/no-os-command-from-path
  const output = execFileSync('git', args, { cwd: REPOSITORY_ROOT, encoding: 'utf8', stdio: shown ? 'inherit' : 'pipe' });

  return (output ?? '').trim();
};

/**
 * Lists the files with their versions for an error message: "package.json 0.1.2, apps/web/package.json 0.1.0"
 *
 * @param {readonly IFileVersion[]} versions
 *
 * @returns {string}
 */
const describe = (versions: readonly IFileVersion[]): string =>
  versions.map(({ file, version }) => `${file} ${String(version)}`).join(', ');

/**
 * Reads a package.json from the working tree or from the git index
 *
 * @param {string} file
 * @param {boolean} fromIndex
 *
 * @throws {Error} If the file is missing or is not JSON
 *
 * @returns {IPackageManifest}
 */
const readManifest = (file: string, fromIndex: boolean): IPackageManifest => {
  const text = fromIndex ? git(['show', `:${file}`]) : readFileSync(path.join(REPOSITORY_ROOT, file), 'utf8');

  return JSON.parse(text) as IPackageManifest;
};

/**
 * Reads the one version every package.json carries
 *
 * @param {boolean} fromIndex
 *
 * @throws {Error} If a version is not "major.minor.patch" or the files carry different versions
 *
 * @returns {string}
 */
const readSharedVersion = (fromIndex: boolean): string => {
  const versions: IFileVersion[] = PACKAGE_FILES.map(file => ({ file, version: readManifest(file, fromIndex).version }));
  const malformed = versions.filter(({ version }) => typeof version !== 'string' || !VERSION_FORMAT.test(version));

  if (malformed.length > 0) {
    throw new Error(`Not a "major.minor.patch" version: ${describe(malformed)}`);
  }

  const distinct = new Set(versions.map(({ version }) => version as string));

  if (distinct.size > 1) {
    throw new Error(`Every package.json carries one version, these differ: ${describe(versions)}`);
  }

  return [...distinct][0] as string;
};

/**
 * The version with one part raised by one and the parts after it reset, as semantic versioning orders:
 * patch "0.1.2" → "0.1.3", minor "0.1.2" → "0.2.0", major "0.1.2" → "1.0.0"
 *
 * @param {string} version
 * @param {ReleasePartType} part
 *
 * @returns {string}
 */
const nextVersion = (version: string, part: ReleasePartType): string => {
  const [, major = '0', minor = '0', patch = '0'] = VERSION_FORMAT.exec(version) ?? [];

  if (part === 'major') {
    return `${+major + 1}.0.0`;
  }

  if (part === 'minor') {
    return `${major}.${+minor + 1}.0`;
  }

  return `${major}.${minor}.${+patch + 1}`;
};

/**
 * Sets the version of every package.json in the working tree, keeping the order of the fields
 *
 * @param {string} version
 *
 * @returns {void}
 */
const writeVersion = (version: string): void => {
  for (const file of PACKAGE_FILES) {
    const manifest = readManifest(file, false);

    writeFileSync(path.join(REPOSITORY_ROOT, file), `${JSON.stringify({ ...manifest, version }, null, JSON_INDENT)}\n`);
  }
};

/**
 * Tag of the next release: the shared version of the working tree with one part raised
 *
 * @param {ReleasePartType} part
 *
 * @throws {Error} If the package.json files carry no single "major.minor.patch" version
 *
 * @returns {string}
 */
const nextTag = (part: ReleasePartType): string => `v${nextVersion(readSharedVersion(false), part)}`;

/**
 * Every reason a release with this tag would stop: another branch, uncommitted changes, an existing tag
 *
 * @param {string} tag
 *
 * @returns {string[]} Empty when the release can go ahead
 */
const findReleaseBlockers = (tag: string): string[] => {
  const blockers: string[] = [];
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);

  if (branch !== RELEASE_BRANCH) {
    blockers.push(`A release is cut from ${RELEASE_BRANCH}, not from ${branch}`);
  }

  if (git(['status', '--porcelain', '--untracked-files=no']) !== '') {
    blockers.push('The working tree has uncommitted changes: commit or stash them first');
  }

  if (git(['tag', '--list', tag]) !== '') {
    blockers.push(`Tag ${tag} already exists`);
  }

  return blockers;
};

/**
 * Raises one part of the version of every package.json, commits it and tags the commit. The push stays with the user:
 * pushing the tag deploys
 *
 * @param {ReleasePartType} part
 *
 * @throws {Error} If not on a clean release branch, the tag exists or the commit fails (the files are then restored)
 *
 * @returns {string} The new tag
 */
const release = (part: ReleasePartType): string => {
  const tag = nextTag(part);
  const blockers = findReleaseBlockers(tag);

  if (blockers.length > 0) {
    throw new Error(blockers.join('\n'));
  }

  writeVersion(tag.slice(1));

  try {
    git(['add', '--', ...PACKAGE_FILES], true);
    git(['commit', '--message', `chore(release): ${tag}`], true);
  } catch (error) {
    git(['checkout', 'HEAD', '--', ...PACKAGE_FILES]);
    throw new Error(`The release commit failed, every package.json is restored: ${(error as Error).message}`, { cause: error });
  }

  git(['tag', '--annotate', tag, '--message', tag], true);

  return tag;
};

/**
 * Prints the tag the release would make and every reason it would stop, writing nothing. Exits with 1 when the release
 * would stop, so the answer to "would it go ahead" is the exit code as well
 *
 * @param {ReleasePartType} part
 *
 * @throws {Error} If the package.json files carry no single "major.minor.patch" version
 *
 * @returns {void}
 */
const dryRunRelease = (part: ReleasePartType): void => {
  const tag = nextTag(part);
  const blockers = findReleaseBlockers(tag);

  console.log(`Next release: ${tag}`);

  for (const blocker of blockers) {
    console.error(`Would stop: ${blocker}`);
  }

  process.exitCode = blockers.length > 0 ? 1 : 0;
};

/**
 * Reads the options of the release command: at most one of --minor and --major, and --dry-run, in any order
 *
 * @param {readonly string[]} options
 *
 * @returns {IReleaseOptions | null} Null for an unknown, repeated or conflicting option
 */
const parseReleaseOptions = (options: readonly string[]): IReleaseOptions | null => {
  const parts = options.filter(option => option in PART_FLAGS);
  const dryRuns = options.filter(option => option === DRY_RUN_FLAG);

  if (parts.length > 1 || dryRuns.length > 1 || parts.length + dryRuns.length !== options.length) {
    return null;
  }

  return { part: parts[0] === undefined ? 'patch' : (PART_FLAGS[parts[0]] ?? 'patch'), dryRun: dryRuns.length === 1 };
};

const [command, ...options] = process.argv.slice(2);
const releaseOptions = command === 'release' ? parseReleaseOptions(options) : null;

try {
  if (command === 'check' && options.length === 0) {
    console.log(`${PACKAGE_FILES.length} package.json files at version ${readSharedVersion(true)}`);
  } else if (releaseOptions?.dryRun) {
    dryRunRelease(releaseOptions.part);
  } else if (releaseOptions) {
    console.log(`Released ${release(releaseOptions.part)}. Deploy: git push --follow-tags`);
  } else {
    console.error(USAGE);
    process.exitCode = command === '--help' ? 0 : 1;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
