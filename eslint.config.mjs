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
    'docs/api-python/**',
    '**/.venv/**',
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
      // Only a file in the same folder or below is imported by a relative path. What is in another
      // package goes by the package's name, and so does another folder of the same package. (This
      // is the TypeScript version of the rule because the ones below use no-restricted-imports.)
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^\\.\\.(/|$)',
              message:
                "Import by the package's name (or by @/ in the site), not by a relative path.",
            },
          ],
        },
      ],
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
    ignores: ['apps/web/lib/zod.ts', 'apps/web/apps/sip-phone/**'],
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
    // The SIP phone stays modular so it could become its own package (ADR 0025): it may use
    // the shadcn/ui parts and `cn`, but nothing else from the site. It has no zod either, and
    // this rule replaces the one above for its files, so it doesn't repeat the zod pattern.
    files: ['apps/web/apps/sip-phone/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^zod(/|$)',
              message: 'The SIP phone takes no zod: it must not depend on the site.',
            },
            {
              regex: '^@/(?!apps/sip-phone/|components/ui/|components/audio-ui/|lib/utils$)',
              message:
                'The SIP phone may import only itself, @/components/ui/*, @/components/audio-ui/* and @/lib/utils from the site.',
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
  {
    // audio-ui's waveform, kept as its registry ships it so an update is a clean copy (ADR 0021).
    files: ['apps/web/components/audio-ui/**', 'apps/web/lib/engine/**', 'apps/web/lib/webgl/**'],
    rules: {
      'tsdoc/syntax': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-restricted-imports': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
      // Marks the files whose types this repo's stricter settings reject.
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-nocheck': 'allow-with-description' }],
    },
  },
]);
