/**
 * Secret files a scanner asks for: `.env` files, git metadata and cloud credential files.
 *
 * The list comes from a real scan of this site (one IP, about 270 GET requests for leaked
 * secrets), cut down to what this stack could plausibly leak: a Node/Next.js app with an
 * `.env` file, built from a git checkout and deployed to AWS. Paths aimed at PHP, WordPress,
 * Laravel, Google Cloud and Firebase are left out, since nothing here uses them.
 *
 * Each path must answer 404 and its body must not look like the file it asked for. Against the
 * deployed site, Cloudflare may block a probe first with a 403, which is just as good.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

/** `.env` name variants, requested at the site root. */
const envNames = [
  '.env',
  '.env.local',
  '.env.development',
  '.env.development.local',
  '.env.production',
  '.env.production.local',
  '.env.test',
  '.env.example',
  '.env.sample',
  '.env.docker',
  '.env.ci',
  '.env.bak',
  '.env.backup',
  '.env.old',
  '.env.save',
  '.env.swp',
  '.env.txt',
  '.env.json',
  '.env.yml',
  '.env~',
];

/**
 * Folders a scanner tries `.env` under that match this repo's layout or tools: Next.js,
 * Node, React, the API, Docker, the deploy files, AWS and SES.
 */
const envFolders = [
  'next',
  'node',
  'react',
  'app',
  'apps',
  'apps/web',
  'api',
  'backend',
  'frontend',
  'src',
  'public',
  'static',
  'config',
  'docker',
  'deploy',
  'aws',
  'ses',
  'build',
  'dist',
  'current',
  'opt',
];

const gitFiles = ['.git/config', '.git/HEAD', '.git/.env'];

/** The generic credential files from the scan, plus the AWS CLI's own files. */
const credentialFiles = [
  'credentials.json',
  'key.json',
  'keyfile.json',
  'service-account.json',
  '.aws/credentials',
  '.aws/config',
];

/** What the asked-for file would look like if it leaked. */
const leakSigns: RegExp[] = [
  /^\s*(export\s+)?[A-Z][A-Z0-9_]*\s*=/m, // a dotenv line such as AWS_REGION=us-east-1
  /^\s*\[(core|remote|branch)[\s\]"]/m, // a git config section
  /^ref: refs\//m, // .git/HEAD
  /aws_(access_key_id|secret_access_key)/i,
  /"private_key"\s*:/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

/** 404 from the site, or 403 when Cloudflare blocks the probe before it reaches the site. */
const notServed = [403, 404];

const paths = [
  ...envNames.map((name) => `/${name}`),
  ...envFolders.map((folder) => `/${folder}/.env`),
  ...gitFiles.map((file) => `/${file}`),
  ...credentialFiles.map((file) => `/${file}`),
];

test.describe('secret files are not served', () => {
  for (const path of paths) {
    test(`GET ${path} is not found and leaks nothing`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });
      expect(notServed).toContain(response.status());
      const body = await response.text();
      for (const sign of leakSigns) expect(body).not.toMatch(sign);
    });
  }
});
