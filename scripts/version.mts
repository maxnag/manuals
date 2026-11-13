/**
 * One version for the whole monorepo: the root package.json and every workspace package carry the same "x.y.z",
 * and the deploy tag is "v" + that version. Executed by Node's built-in TypeScript type stripping without a build step:
 * `node scripts/version.mts <check | release>`.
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
const USAGE = `Usage: node scripts/version.mts <check | release>
  check    every package.json in the git index (what is about to be committed) has the same version
  release  on a clean ${RELEASE_BRANCH}: raises the patch version of every package.json, commits "chore(release): vX.Y.Z"
           and tags it vX.Y.Z; deploy with git push --follow-tags`;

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
 * The version with its patch part raised by one: "0.1.2" → "0.1.3"
 *
 * @param {string} version
 *
 * @returns {string}
 */
const nextPatch = (version: string): string => {
  const [, major, minor, patch] = VERSION_FORMAT.exec(version) ?? [];

  return `${major}.${minor}.${+(patch ?? 0) + 1}`;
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
 * Raises the patch version of every package.json, commits it and tags the commit. The push stays with the user:
 * pushing the tag deploys
 *
 * @throws {Error} If not on a clean release branch, the tag exists or the commit fails (the files are then restored)
 *
 * @returns {string} The new tag
 */
const release = (): string => {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);

  if (branch !== RELEASE_BRANCH) {
    throw new Error(`A release is cut from ${RELEASE_BRANCH}, not from ${branch}`);
  }

  if (git(['status', '--porcelain', '--untracked-files=no']) !== '') {
    throw new Error('The working tree has uncommitted changes: commit or stash them first');
  }

  const tag = `v${nextPatch(readSharedVersion(false))}`;

  if (git(['tag', '--list', tag]) !== '') {
    throw new Error(`Tag ${tag} already exists`);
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

const [command] = process.argv.slice(2);

try {
  if (command === 'check') {
    console.log(`${PACKAGE_FILES.length} package.json files at version ${readSharedVersion(true)}`);
  } else if (command === 'release') {
    console.log(`Released ${release()}. Deploy: git push --follow-tags`);
  } else {
    console.error(USAGE);
    process.exitCode = command === '--help' ? 0 : 1;
  }
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
