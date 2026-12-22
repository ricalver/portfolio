// @vitest-environment node
/**
 * Checks on the workflow files: a visitor's test run must never redeploy the site (ADR 0022).
 *
 * @packageDocumentation
 */

import { readFileSync } from 'node:fs';

const workflow = (name: string) =>
  readFileSync(new URL(`../../../../../.github/workflows/${name}`, import.meta.url), 'utf8');

/** A top-level block of a workflow, such as `on`, without comments. */
function block(text: string, key: string): string {
  const [, body = ''] = new RegExp(`^${key}:\\n((?:[ ]+.*\\n|\\n)+)`, 'm').exec(text) ?? [];
  return body.replace(/^\s*#.*\n/gm, '').trim();
}

describe('visitor test runs', () => {
  const visitor = workflow('visitor-tests.yml');

  it('test main, the version the live site runs', () => {
    const [firstCheckout = ''] = /uses: actions\/checkout[\s\S]*?\n {6}- /.exec(visitor) ?? [];
    expect(firstCheckout).toContain('ref: main');
  });

  it('can only read the repo, and hold no secrets', () => {
    expect(block(visitor, 'permissions')).toBe('contents: read');
    expect(visitor.match(/permissions:/g)).toHaveLength(1);
    expect(visitor).not.toMatch(/secrets\.|environment:|id-token|git push|gh workflow/);
  });

  it('do not set off a deploy, which takes a push to main or a person', () => {
    expect(block(workflow('deploy.yml'), 'on')).toMatch(
      /^push:\n +branches: \[main\]\n +workflow_dispatch:$/,
    );
    const group = (text: string) => /group: (.+)/.exec(block(text, 'concurrency'))?.[1];
    expect(group(visitor)).not.toBe(group(workflow('deploy.yml')));
  });
});
