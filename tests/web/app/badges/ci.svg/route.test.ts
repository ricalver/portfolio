/**
 * Unit tests for `GET /badges/ci.svg`: GitHub's badge passes through with safe headers, and
 * anything else becomes the "status unknown" badge.
 *
 * @packageDocumentation
 */

import { ciBadgeSource, maxBadgeBytes, unknownBadge } from '@/lib/badge';
import { GET } from '@/app/badges/ci.svg/route';

const passing = '<svg xmlns="http://www.w3.org/2000/svg"><title>CI - passing</title></svg>';
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Answers the next fetch with this body and content type. */
function github(body: string, type = 'image/svg+xml; charset=utf-8', status = 200) {
  fetchMock.mockResolvedValueOnce(
    new Response(body, { status, headers: { 'content-type': type } }),
  );
}

describe('GET /badges/ci.svg', () => {
  it("fetches GitHub's badge for main and serves it, cached for five minutes", async () => {
    github(passing);
    const response = await GET();

    expect(fetchMock.mock.calls[0]?.[0]).toBe(ciBadgeSource);
    expect(ciBadgeSource).toBe(
      'https://github.com/ricalver/portfolio/actions/workflows/ci.yml/badge.svg?branch=main',
    );
    expect(await response.text()).toBe(passing);
    expect(response.headers.get('content-type')).toBe('image/svg+xml; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
  });

  it('serves the SVG with a sandboxing policy and no type sniffing', async () => {
    github(passing);
    const response = await GET();

    expect(response.headers.get('content-security-policy')).toContain('sandbox');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it.each([
    ['GitHub answers 500', () => github('oops', 'text/plain', 500)],
    ['GitHub answers with an HTML page', () => github('<html>login</html>', 'text/html')],
    ['the body is not an SVG', () => github('not an svg')],
    ['the SVG is too large', () => github(`<svg>${'x'.repeat(maxBadgeBytes)}</svg>`)],
    ['GitHub cannot be reached', () => fetchMock.mockRejectedValueOnce(new TypeError('offline'))],
  ])('serves the unknown badge, cached for a minute, when %s', async (_label, respond) => {
    respond();
    const response = await GET();

    expect(await response.text()).toBe(unknownBadge);
    expect(response.headers.get('content-type')).toBe('image/svg+xml; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
  });
});
