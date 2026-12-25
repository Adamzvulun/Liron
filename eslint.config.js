import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import { defineConfig, globalIgnores } from 'eslint/config';

const SUPABASE_PARTS = {
  group: ['@supabase/supabase-js', '@supabase/supabase-js/*'],
  message: 'Import from the part: @supabase/auth-js, postgrest-js, realtime-js or storage-js.',
};
const ZOD_MINI =
  'Import zod/mini: the full zod shares its core with the first load and adds about 8 kB to it (#1428).';

export default defineConfig([
  // Only the app is linted; docs/ (with its spikes) and sources/ are throwaway or reference material.
  globalIgnores(['dist', 'reports', '.stryker-tmp', 'docs', 'sources', '.claude']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.strict,
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
      prettier,
    ],
    languageOptions: { ecmaVersion: 2023, globals: globals.browser },
  },
  {
    // The whole library would put every part back before the square (ADR 0072). Types too, so
    // the app does not lean on a package it is not built with.
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      // The rule below doesn't see `import()`.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression[source.value=/^@supabase\\u002Fsupabase-js(\\u002F|$)/]',
          message:
            'Import from the part: @supabase/auth-js, postgrest-js, realtime-js or storage-js.',
        },
      ],
      'no-restricted-imports': ['error', { patterns: [SUPABASE_PARTS] }],
    },
  },
  {
    // Tests may use the full zod. These options replace the ones above, so both are listed.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [SUPABASE_PARTS, { regex: '^zod(?!/mini$)(/|$)', message: ZOD_MINI }],
        },
      ],
    },
  },
  {
    // A browser test takes `test` from its fixtures, which fail it when the page crashes.
    files: ['tests/e2e/**/*.spec.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@playwright/test',
              importNames: ['test', 'expect'],
              allowTypeImports: true,
              message: 'Import test and expect from ./fixtures.ts (tests/e2e/fixtures.ts).',
            },
          ],
        },
      ],
    },
  },
]);
