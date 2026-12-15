#!/usr/bin/env node
// PostToolUse hook: runs Prettier, then ESLint --fix, on the file Claude just edited.
// Reads the hook payload from stdin. Lint errors that remain are reported back to Claude
// (exit code 2) so it fixes them before moving on. Calls the local binaries through node,
// so it works without a global pnpm and on Windows, macOS and Linux alike.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const PRETTIER_EXT = /\.(c|m)?(j|t)sx?$|\.(json|css|md|ya?ml)$/;
const ESLINT_EXT = /\.(c|m)?(j|t)sx?$/;

let input = '';
for await (const chunk of process.stdin) input += chunk;

let filePath;
try {
  filePath = JSON.parse(input)?.tool_input?.file_path;
} catch {
  process.exit(0);
}
if (!filePath) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const rel = relative(root, filePath);
if (rel.startsWith('..') || rel.includes('node_modules')) process.exit(0);

const prettierBin = join(root, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
const eslintBin = join(root, 'node_modules', 'eslint', 'bin', 'eslint.js');

// Dependencies not installed yet: nothing to run.
if (!existsSync(prettierBin) || !existsSync(eslintBin)) process.exit(0);

const run = (bin, args) =>
  spawnSync(process.execPath, [bin, ...args], { cwd: root, encoding: 'utf8' });

if (PRETTIER_EXT.test(rel)) {
  run(prettierBin, ['--write', '--ignore-unknown', rel]);
}

if (ESLINT_EXT.test(rel)) {
  const result = run(eslintBin, ['--fix', '--max-warnings=0', rel]);
  if (result.status !== 0) {
    console.error(`ESLint found problems in ${rel}:\n${result.stdout}${result.stderr}`);
    process.exit(2);
  }
}
