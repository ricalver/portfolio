// Writes telephony-results.json from the files pytest left in tests/telephony/results:
//   node scripts/telephony-report.mjs [checkout]
//
// `checkout` is the copy of the repo that ran the tests, this one by default. TESTED_BRANCH names its
// branch, for runs that GitHub lists under another.
//
// The /tests page shows each test call's SIP log, and the page is public. So this hides addresses,
// tokens and credentials in the logs with the browser phone's own scrubber, and cuts long logs.
// CI uploads only this file, never pytest's.
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scrubSipText } from '@portfolio/web/apps/sip-phone/core/scrub.ts';
import { joinReports } from './lib/join-reports.mjs';
import { shortenLog } from './lib/shorten-log.mjs';

const root = process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url));
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' });

const reports = globSync('*.json', { cwd: join(root, 'tests/telephony/results') })
  .toSorted()
  .map((file) => JSON.parse(readFileSync(join(root, 'tests/telephony/results', file), 'utf8')))
  .filter(({ tests }) => tests.length > 0);
if (reports.length === 0) {
  console.log('No pytest results: the telephony tests did not run.');
  process.exit();
}
const report = joinReports(reports.map((each) => ({ ...each, commit: commit.slice(0, 7) })));
for (const [id, log] of Object.entries(report.logs))
  report.logs[id] = shortenLog(scrubSipText(log));
for (const byProject of Object.values(report.results)) {
  for (const result of Object.values(byProject)) if (result[2]) result[2] = scrubSipText(result[2]);
}
const branch = process.env.TESTED_BRANCH;
writeFileSync(
  join(root, 'telephony-results.json'),
  JSON.stringify({ ...report, ...(branch && { branch }) }),
);
console.log(
  `telephony-results.json: ${report.tests.length} tests, ${Object.keys(report.logs).length} logs`,
);
