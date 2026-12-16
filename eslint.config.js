import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import importX from 'eslint-plugin-import-x';
import i18next from 'eslint-plugin-i18next';
import globals from 'globals';

const typescriptFiles = ['**/*.{ts,tsx}'];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/dev-dist/**',
      'design/**',
      '.direnv/**',
      '.data/**',
      '**/*.tsbuildinfo',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: typescriptFiles,
    languageOptions: {
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
  },
  // Dependency direction: web ⇄ server never cross;
  // core never imports server/web; contracts never imports anything internal.
  {
    files: typescriptFiles,
    plugins: { 'import-x': importX },
    rules: {
      'import-x/no-restricted-paths': [
        'error',
        {
          zones: [
            { target: './apps/web/**', from: './apps/server/**' },
            { target: './apps/server/**', from: './apps/web/**' },
            { target: './packages/core/**', from: ['./apps/server/**', './apps/web/**'] },
            {
              target: './packages/contracts/**',
              from: ['./apps/server/**', './apps/web/**', './packages/core/**'],
            },
          ],
        },
      ],
    },
  },
  // core may import contracts types only
  {
    files: ['packages/core/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@prime/contracts',
              allowTypeImports: true,
              message: 'core may import @prime/contracts types only.',
            },
          ],
        },
      ],
    },
  },
  // Direct Kysely calls only inside repos/, db/, admin/.
  {
    files: ['apps/server/src/**/*.ts'],
    ignores: [
      'apps/server/src/repos/**',
      'apps/server/src/db/**',
      'apps/server/src/admin/**',
      'apps/server/src/services/admin/**',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression > MemberExpression[property.name=/^(selectFrom|updateTable|deleteFrom|insertInto)$/]',
          message:
            'Direct Kysely queries are only allowed inside repos/, db/, admin/.',
        },
      ],
    },
  },
  // No literal user-facing strings in feature/UI components
  {
    files: ['apps/web/src/features/**/*.{ts,tsx}', 'apps/web/src/ui/**/*.{ts,tsx}'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': ['error', { mode: 'jsx-text-only' }],
    },
  },
  // React hooks + a11y for the web app
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks, 'jsx-a11y': jsxA11y },
    languageOptions: { globals: globals.browser },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,
    },
  },
  // Node globals for server, e2e, scripts, config files
  {
    files: [
      'apps/server/**/*.ts',
      'e2e/**/*.ts',
      'scripts/**/*.{sh,mjs}',
      '**/*.config.{js,ts,mjs}',
      'apps/server/scripts/**/*.mjs',
      'apps/web/scripts/**/*.mjs',
    ],
    languageOptions: { globals: globals.node },
  },
);
