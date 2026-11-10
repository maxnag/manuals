import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import { createTypeScriptImportResolver } from 'eslint-import-resolver-typescript';
import { flatConfigs as importXConfigs } from 'eslint-plugin-import-x';
import jest from 'eslint-plugin-jest';
import prettierRecommended from 'eslint-plugin-prettier/recommended';
import reactHooks from 'eslint-plugin-react-hooks';
import sonarjs, { configs as sonarjsConfigs } from 'eslint-plugin-sonarjs';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import { configs as tseslintConfigs } from 'typescript-eslint';

const TS_FILES = ['**/*.ts', '**/*.mts', '**/*.tsx'];
const WEB_FILES = ['apps/web/**/*.{ts,tsx}'];
/**
 * Taken from the default export: the plugin is CommonJS, and its typings declare a named `configs` export that
 * does not exist at runtime under ESM
 */
// eslint-disable-next-line import-x/no-named-as-default-member
const { configs: nextConfigs } = nextPlugin;
const TEST_FILES = ['**/*.spec.ts', '**/*.spec.tsx', '**/*.e2e-spec.ts'];
const MAX_PARAMS_MESSAGE = 'More than 5 parameters — pass a single readonly params object instead (.claude/rules/code-style.md).';

const numberCastUnaryPlus = {
  selector: 'CallExpression[callee.name="Number"]',
  message:
    'Cast to a number with unary plus — +value, not Number(value); Number() only where + does not compile: bigint, unknown (.claude/rules/code-style.md).'
};

const maxParams = [
  'FunctionDeclaration[params.length>5]',
  'ArrowFunctionExpression[params.length>5]',
  'MethodDefinition[kind!="constructor"] > FunctionExpression[params.length>5]',
  'TSDeclareMethod[kind!="constructor"][params.length>5]',
  'TSMethodSignature[params.length>5]'
].map(selector => ({ selector, message: MAX_PARAMS_MESSAGE }));

export default defineConfig(
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', '**/.next/**', '**/next-env.d.ts', '.idea/**', '.claude/**', 'docs/**']
  },
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest
      }
    }
  },
  js.configs.recommended,
  importXConfigs.recommended,
  {
    ...importXConfigs.typescript,
    settings: {
      ...importXConfigs.typescript.settings,
      'import-x/resolver': undefined,
      'import-x/resolver-next': [
        createTypeScriptImportResolver({
          project: ['apps/*/tsconfig.json', 'packages/*/tsconfig.json'],
          noWarnOnMultipleProjects: true
        })
      ]
    }
  },
  {
    files: TS_FILES,
    extends: [tseslintConfigs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname
      }
    },
    rules: {
      '@typescript-eslint/consistent-type-definitions': 'error',
      '@typescript-eslint/dot-notation': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/unbound-method': ['error', { ignoreStatic: true }],
      '@typescript-eslint/no-namespace': 'off',
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          varsIgnorePattern: '^_',
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_'
        }
      ],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      'class-methods-use-this': 'off',
      'id-match': 'off',
      'import-x/namespace': 'off',
      'import-x/no-cycle': ['warn', { maxDepth: '∞', ignoreExternal: true }],
      'import-x/no-extraneous-dependencies': [
        'error',
        {
          devDependencies: true,
          optionalDependencies: false,
          peerDependencies: false
        }
      ],
      'import-x/no-named-as-default': 'off',
      'import-x/no-unresolved': 'off',
      'import-x/order': 'off',
      'import-x/prefer-default-export': 'off',
      'no-underscore-dangle': 'off',
      'no-useless-assignment': 'off',
      'object-shorthand': 'off',
      'padding-line-between-statements': [
        'error',
        {
          blankLine: 'always',
          prev: '*',
          next: ['return', 'if', 'iife', 'switch', 'try', 'do', 'while', 'for', 'class', 'function']
        },
        {
          blankLine: 'always',
          prev: ['const', 'let', 'var'],
          next: '*'
        },
        {
          blankLine: 'any',
          prev: ['const', 'let', 'var'],
          next: ['const', 'let', 'var']
        }
      ],
      'preserve-caught-error': 'off'
    }
  },
  {
    files: TS_FILES,
    plugins: { sonarjs },
    rules: {
      ...sonarjsConfigs.recommended.rules,
      'sonarjs/no-unused-vars': 'off',
      'sonarjs/no-duplicate-string': 'off',
      'sonarjs/no-small-switch': 'off',
      'sonarjs/no-useless-catch': 'off',
      'sonarjs/no-nested-functions': ['error', { threshold: 6 }],
      'sonarjs/new-operator-misuse': 'off',
      'sonarjs/fixme-tag': ['warn'],
      'sonarjs/todo-tag': ['warn'],
      'sonarjs/no-commented-code': ['warn'],
      'sonarjs/cognitive-complexity': ['error', 30],
      'sonarjs/no-trivial-assertions': 'off',
      'sonarjs/prefer-specific-assertions': 'off',
      'sonarjs/no-hardcoded-passwords': 'off'
    }
  },
  {
    files: TS_FILES,
    ignores: TEST_FILES,
    rules: {
      'no-restricted-syntax': ['error', ...maxParams, numberCastUnaryPlus]
    }
  },
  {
    files: ['**/controllers/*.ts'],
    ignores: TEST_FILES,
    rules: {
      'no-restricted-syntax': ['error', numberCastUnaryPlus]
    }
  },
  {
    files: WEB_FILES,
    extends: [reactHooks.configs.flat.recommended],
    plugins: { '@next/next': nextPlugin },
    settings: { next: { rootDir: 'apps/web/' } },
    languageOptions: {
      globals: globals.browser
    },
    rules: {
      ...nextConfigs['core-web-vitals'].rules
    }
  },
  {
    files: TEST_FILES,
    plugins: { jest },
    rules: {
      '@typescript-eslint/unbound-method': 'off',
      'jest/unbound-method': ['error', { ignoreStatic: true }]
    }
  },
  prettierRecommended,
  {
    files: TS_FILES,
    rules: {
      curly: ['error', 'all']
    }
  }
);
