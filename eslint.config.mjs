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
    // Locked upstream copy (skills-lock.json).
    '.claude/skills/shadcn/**',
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
    // Zod must come from lib/zod.ts, which turns off its eval probe (ADR 0033).
    files: ['apps/web/**/*.{ts,tsx}'],
    ignores: ['apps/web/lib/zod.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^zod(/|$)',
              message:
                "Import { z } from '@/lib/zod' instead: it stops zod from trying eval, which the Content-Security-Policy does not allow.",
            },
          ],
        },
      ],
    },
  },
  {
    // Playwright fixtures call a parameter named `use`; it is not the React hook.
    files: ['tests/e2e/**'],
    rules: { 'react-hooks/rules-of-hooks': 'off' },
  },
  prettier,
]);
