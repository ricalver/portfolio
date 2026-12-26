// Joins small reports, such as the Playwright and the telephony results of one CI run, into one.

/** Every test of `reports`, which must all be of the same commit and share no test. */
export function joinReports(reports) {
  const joined = {
    commit: reports[0].commit,
    startedAt: reports.map(({ startedAt }) => startedAt).toSorted()[0],
    durationMs: reports.reduce((sum, { durationMs }) => sum + durationMs, 0),
    projects: [...new Set(reports.flatMap(({ projects }) => projects))],
    tests: reports.flatMap(({ tests }) => tests),
    results: Object.assign({}, ...reports.map(({ results }) => results)),
    blocks: [],
    codeOf: {},
    logs: Object.assign({}, ...reports.map(({ logs }) => logs ?? {})),
  };
  for (const { blocks, codeOf } of reports) {
    const offset = joined.blocks.length;
    joined.blocks.push(...blocks);
    for (const [id, block] of Object.entries(codeOf)) joined.codeOf[id] = block + offset;
  }
  const branch = reports.find((report) => report.branch)?.branch;
  return { ...joined, ...(branch ? { branch } : {}) };
}
