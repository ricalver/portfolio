// Joins the results of a run's jobs into the one file the /tests page reads:
//   node scripts/join-results.mjs test-results.json playwright-results.json telephony-results.json
//
// The first name is the file to write; the others are read, and may be missing, as when a pull
// request runs only one kind of test.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { joinReports } from './lib/join-reports.mjs';

const [out, ...parts] = process.argv.slice(2);
const reports = parts
  .filter((path) => existsSync(path))
  .map((path) => JSON.parse(readFileSync(path, 'utf8')));
if (reports.length === 0) {
  console.log('No results: no tests ran.');
  process.exit();
}
writeFileSync(out, JSON.stringify(joinReports(reports)));
console.log(`${out}: ${reports.map(({ tests }) => `${tests.length} tests`).join(' + ')}`);
