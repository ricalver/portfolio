import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';
import tsdoc from 'eslint-plugin-tsdoc';

export default defineConfig([
  globalIgnores([
    '**/node_modules/**',
    '.worktrees/**',
    '**/.next/**',
    '**/coverage/**',
    '**/next-env.d.ts',
    '**/playwright-report/**',
    '**/test-results/**',
    'docs/api/**',
  ]),
  ...nextVitals,
  ...nextTs,
  {
    settings: {
      next: { rootDir: 'apps/web' },
      react: { version: '19.3' },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['.claude/hooks/**', 'scripts/**', '*.config.{js,mjs}'],
    rules: { 'no-console': 'off', 'import/no-anonymous-default-export': 'off' },
  },
  {
    // Doc comments must be valid TSDoc, so TypeDoc renders them as written (pnpm docs:api).
    files: ['apps/**/*.{ts,tsx}', 'tests/e2e/**/*.ts'],
    plugins: { tsdoc },
    rules: { 'tsdoc/syntax': 'error' },
  },
  {
    // Playwright fixtures call a parameter named `use`; it is not the React hook.
    files: ['tests/e2e/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  prettier,
]);
