module.exports = {
  arrowParens: 'avoid',
  bracketSameLine: true,
  endOfLine: 'auto',
  htmlWhitespaceSensitivity: 'ignore',
  printWidth: 140,
  semi: true,
  singleQuote: true,
  tabWidth: 2,
  trailingComma: 'none',
  plugins: ['@trivago/prettier-plugin-sort-imports'],
  importOrder: ['^@manuals/(.*)$', '^[./]'],
  importOrderSeparation: true,
  importOrderSortSpecifiers: true,
  importOrderParserPlugins: ['typescript', 'jsx', 'decorators-legacy']
};
