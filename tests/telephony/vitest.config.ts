import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const web = fileURLToPath(new URL('../../apps/web', import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': web },
    // One copy of each with the site, whose code these tests load.
    dedupe: ['next', 'react', 'react-dom'],
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'phone-ui',
          include: ['phone-ui/**/*.test.{ts,tsx}'],
          environment: 'jsdom',
          globals: true,
          setupFiles: ['@portfolio/web-tests/setup'],
        },
      },
      {
        extends: true,
        test: {
          name: 'server',
          include: ['**/*.test.ts'],
          exclude: ['phone-ui/**', '**/node_modules/**'],
          environment: 'node',
          globals: true,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      allowExternal: true,
      include: ['**/apps/sip-bridge/src/**', '**/apps/web/apps/**', '**/apps/web/lib/voice/**'],
    },
  },
});
