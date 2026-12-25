/**
 * The `/_next/image` optimizer fetches remote images on the server, so a loose allowlist
 * would let anyone use this site to fetch other hosts (server-side request forgery),
 * including the AWS instance metadata service. next.config.ts allows exactly one source:
 * this account's GitHub avatar. Against the deployed site, Cloudflare may block a probe
 * first with a 403, which is just as good.
 *
 * @packageDocumentation
 */

import { expect, test } from '@portfolio/e2e/fixtures/api-logging';

const refused = [
  { name: 'another site', url: 'https://example.com/a.png' },
  { name: 'another GitHub avatar', url: 'https://avatars.githubusercontent.com/u/1' },
  {
    // Each made-up query would be fetched, resized and cached again.
    name: 'the allowed avatar with another query string',
    url: 'https://avatars.githubusercontent.com/u/26770808?s=480&x=1',
  },
  {
    name: 'the allowed avatar with no query string',
    url: 'https://avatars.githubusercontent.com/u/26770808',
  },
  {
    name: 'a path under the allowed avatar',
    url: 'https://avatars.githubusercontent.com/u/26770808/../1',
  },
  {
    name: 'plain HTTP to the allowed host',
    url: 'http://avatars.githubusercontent.com/u/26770808',
  },
  { name: 'the AWS metadata service', url: 'http://169.254.169.254/latest/meta-data/' },
  { name: 'the AWS metadata service by name', url: 'http://instance-data/latest/meta-data/' },
  { name: 'localhost', url: 'http://127.0.0.1:3000/' },
  {
    name: 'a look-alike host',
    url: 'https://avatars.githubusercontent.com.example.com/u/26770808',
  },
  {
    name: 'user info before the host',
    url: 'https://avatars.githubusercontent.com@example.com/u/26770808',
  },
  { name: 'a file URL', url: 'file:///etc/passwd' },
];

test.describe('image optimizer only fetches the allowed avatar', () => {
  test('a request with no url is refused', async ({ request }) => {
    const response = await request.get('/_next/image');
    expect(response.status()).toBe(400);
  });

  for (const { name, url } of refused) {
    test(`refuses ${name}`, async ({ request }) => {
      const response = await request.get('/_next/image', { params: { url, w: '64', q: '75' } });
      expect([400, 403]).toContain(response.status());
      expect(response.headers()['content-type'] ?? '').not.toMatch(/^image\//);
    });
  }

  test('a local path cannot reach files outside the build', async ({ request }) => {
    const response = await request.get('/_next/image', {
      params: { url: '/../.env', w: '64', q: '75' },
    });
    expect([400, 403, 404]).toContain(response.status());
    expect(await response.text()).not.toMatch(/^[A-Z][A-Z0-9_]*=/m);
  });
});
