// @vitest-environment node
/**
 * Unit tests for `POST /api/broken-link`: the request checks, the report check and delivery
 * success and failure.
 *
 * @packageDocumentation
 */

import { reportDelivery } from '@/lib/broken-link/report';
import { POST, maxReportBytes } from './route';

const site = 'http://localhost:3000';
const valid = { path: '/old-page', referrer: 'https://example.com/post' };

/** A POST to the endpoint. Same-origin JSON unless the options say otherwise. */
function post(body: unknown, init: { headers?: Record<string, string>; raw?: string } = {}) {
  return POST(
    new Request(`${site}/api/broken-link`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        host: 'localhost:3000',
        origin: site,
        ...init.headers,
      },
      body: init.raw ?? JSON.stringify(body),
    }),
  );
}

describe('POST /api/broken-link', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('emails a valid report and is never cached', async () => {
    const send = vi.spyOn(reportDelivery, 'send').mockResolvedValue();
    const response = await post({ ...valid, extra: 'ignored' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'sent' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(send).toHaveBeenCalledExactlyOnceWith(valid);
  });

  it('refuses an address on another host with 422 and sends nothing', async () => {
    const send = vi.spyOn(reportDelivery, 'send');
    const response = await post({ path: '//evil.example/x', referrer: '' });
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ status: 'invalid' });
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses a post from another site with 403', async () => {
    const send = vi.spyOn(reportDelivery, 'send');
    const response = await post(valid, { headers: { origin: 'https://evil.example' } });
    expect(response.status).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses a body that is not JSON with 415, or not an object with 400', async () => {
    expect((await post(valid, { headers: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect((await post(null, { raw: '{' })).status).toBe(400);
    expect((await post(['/a'])).status).toBe(400);
  });

  it('refuses a body over the size limit with 413', async () => {
    const response = await post({ path: `/${'a'.repeat(maxReportBytes)}`, referrer: '' });
    expect(response.status).toBe(413);
  });

  it('answers 500 when the email does not go out, logging only the error name', async () => {
    const error = Object.assign(new Error('owner@example.net is not verified'), {
      name: 'MessageRejected',
    });
    vi.spyOn(reportDelivery, 'send').mockRejectedValue(error);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await post(valid);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ status: 'failed' });
    expect(log).toHaveBeenCalledExactlyOnceWith('Broken-link report failed:', 'MessageRejected');
  });
});
