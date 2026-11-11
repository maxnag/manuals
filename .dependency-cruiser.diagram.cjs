/**
 * Dependency graph for `pnpm diagram` (scripts/diagram.sh): which file imports which, coloured by module
 *
 * By default the "vocabulary" is hidden — interfaces, enums, constants and `@manuals/shared`: almost every file
 * imports them, so they turn the graph into a hairball without telling who calls whom.
 * `DIAGRAM_ALL=1` (`--all` in the script) shows them too, with the shared package collapsed into one node.
 */

const SHOW_ALL = process.env.DIAGRAM_ALL === '1';

/**
 * Files that never describe behaviour: tests, test setup and generated typings
 */
const ALWAYS_EXCLUDED = ['[.](?:spec|e2e-spec)[.]tsx?$', '(^|/)jest[.][^/]+$', 'next-env[.]d[.]ts$', '(^|/)[.]next/'];

/**
 * Imported by nearly every file — hidden unless `--all`
 */
const VOCABULARY = ['[.]interface[.]ts$', '(^|/)enums[.]ts$', '(^|/)constants[.]ts$', '^packages/shared/'];

/**
 * Fill colour per API module (`apps/api/src/modules/<name>`)
 */
const API_MODULE_COLORS = {
  auth: '#c0392b',
  chat: '#1a237e',
  config: '#7f8c8d',
  database: '#2c3e50',
  documents: '#e67e22',
  eval: '#6d4c41',
  health: '#95a5a6',
  ingestion: '#8e44ad',
  language: '#16a085',
  mcp: '#00838f',
  providers: '#880e4f',
  redis: '#d35400',
  search: '#2980b9',
  storage: '#33691e'
};

/**
 * Fill colour per web layer (`apps/web/src/<name>`)
 */
const WEB_LAYER_COLORS = {
  app: '#01579b',
  components: '#27ae60',
  hooks: '#f39c12',
  client: '#5b9bd5',
  server: '#b71c1c',
  interfaces: '#95a5a6'
};

/**
 * Path regex → colour; the order matters: dependency-cruiser applies the first matching theme rule
 */
const COLORED_PATHS = [
  ...Object.entries(API_MODULE_COLORS).map(([name, color]) => [`^apps/api/src/modules/${name}/`, color]),
  ['^apps/api/src/[^/]+[.]ts$', '#212121'],
  ['^apps/api/', '#455a64'],
  ...Object.entries(WEB_LAYER_COLORS).map(([name, color]) => [`^apps/web/src/${name}/`, color]),
  ['^apps/web/', '#37474f'],
  ['^packages/shared', '#5d4037']
];

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  options: {
    includeOnly: '^(apps|packages)/',
    exclude: { path: SHOW_ALL ? ALWAYS_EXCLUDED : [...ALWAYS_EXCLUDED, ...VOCABULARY] },
    collapse: '^packages/[^/]+',
    tsPreCompilationDeps: true,
    combinedDependencies: true,
    prefix: `phpstorm://open?file=${process.cwd()}/`,
    reporterOptions: {
      dot: {
        theme: {
          graph: { rankdir: 'TD', splines: 'ortho', nodesep: '0.5', ranksep: '2.0', pad: '2.0' },
          modules: COLORED_PATHS.map(([source, fillcolor]) => ({
            criteria: { source },
            attributes: { fillcolor, fontcolor: 'white', style: 'filled' }
          })),
          dependencies: [
            { criteria: { circular: true }, attributes: { color: '#d0021b', style: 'bold', penwidth: '2' } },
            ...COLORED_PATHS.map(([resolved, color]) => ({ criteria: { resolved }, attributes: { color } }))
          ]
        }
      }
    }
  }
};
