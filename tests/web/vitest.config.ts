import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const here = fileURLToPath(new URL('./', import.meta.url));

export default defineConfig({
  // The site under test. Packages it shares with the tests resolve from here, so there is one copy
  // of each: a second React or a mock of another copy of next/navigation would not work.
  root: fileURLToPath(new URL('../../apps/web', import.meta.url)),
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('../../apps/web', import.meta.url)) },
    dedupe: [
      'next',
      'react',
      'react-dom',
      'react-intersection-observer',
      'swr',
      'vanilla-colorful',
    ],
  },
  test: {
    dir: here,
    environment: 'jsdom',
    globals: true,
    setupFiles: [`${here}setup.ts`],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportsDirectory: `${here}coverage`,
      include: ['app/**', 'lib/**', 'components/**'],
    },
  },
});
