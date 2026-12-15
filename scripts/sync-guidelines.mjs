#!/usr/bin/env node
// Vendors Vercel's Web Interface Guidelines (MIT) into docs/vendor/ so agents can read them offline.
// Run manually or from a scheduled workflow: `node scripts/sync-guidelines.mjs`.
// The file is written with an attribution header and otherwise kept byte-for-byte.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const SOURCE =
  'https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/AGENTS.md';
const TARGET = new URL('../docs/vendor/web-interface-guidelines.md', import.meta.url);

const res = await fetch(SOURCE);
if (!res.ok) {
  console.error(`Fetch failed: ${res.status} ${res.statusText}`);
  process.exit(1);
}
const body = await res.text();
const sha = createHash('sha256').update(body).digest('hex');

const header = [
  '<!--',
  '  Vendored from https://github.com/vercel-labs/web-interface-guidelines under the MIT',
  '  License (see that repo for the full license text). Do not edit by hand; run',
  '  scripts/sync-guidelines.mjs.',
  `  Source: ${SOURCE}`,
  `  sha256: ${sha}`,
  '-->',
  '',
].join('\n');

const next = header + body;
const prev = await readFile(TARGET, 'utf8').catch(() => '');
if (prev === next) {
  console.log('Guidelines already up to date.');
} else {
  await mkdir(new URL('.', TARGET), { recursive: true });
  await writeFile(TARGET, next);
  console.log(`Updated ${TARGET.pathname} (sha256 ${sha.slice(0, 12)}).`);
}
