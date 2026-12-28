/**
 * Unit tests for `POST /api/contact`: the request checks (origin, content type, size, JSON
 * shape), server-side validation that ignores the browser, and delivery success and failure.
 *
 * @packageDocumentation
 */

import { delivery } from '@/lib/contact/deliver';
import { contactMessages, parseContact } from '@/lib/contact/schema';
import { mailWindowSeconds, mailsPerVisitor } from '@/lib/visitor-limit';
import { POST, maxBodyBytes } from '@/app/api/contact/route';

const site = 'http://localhost:3000';
let visitors = 0;
/** A new visitor's address, so one test's sends never count against another's limit. */
const newVisitor = () => `2001:db8:0:${(visitors += 1).toString(16)}::1`;

const valid = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  jobUrl: 'https://example.com/jobs/1',
  message: 'We have a senior SDET role on our voice team.',
};

/** A POST to the endpoint. Same-origin JSON unless the options say otherwise. */
function post(body: unknown, init: { headers?: Record<string, string>; raw?: string } = {}) {
  return POST(
    new Request(`${site}/api/contact`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        host: 'localhost:3000',
        origin: site,
        'cf-connecting-ip': newVisitor(),
        ...init.headers,
      },
      body: init.raw ?? JSON.stringify(body),
    }),
  );
}

describe('POST /api/contact', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('accepts a valid message, hands the cleaned copy to delivery and is never cached', async () => {
    const send = vi.spyOn(delivery, 'send').mockResolvedValue();
    const response = await post({ ...valid, name: '  Jane Smith ' });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'sent' });
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(send).toHaveBeenCalledExactlyOnceWith(valid);
  });

  it('treats a missing job link as empty', async () => {
    const send = vi.spyOn(delivery, 'send').mockResolvedValue();
    const rest = { name: valid.name, email: valid.email, message: valid.message };
    const response = await post(rest);

    expect(response.status).toBe(200);
    expect(send).toHaveBeenCalledExactlyOnceWith({ ...rest, jobUrl: '' });
  });

  it('validates on the server whatever the browser sent, with 422 and field errors', async () => {
    const send = vi.spyOn(delivery, 'send');
    const response = await post({ ...valid, email: 'nope', jobUrl: 'javascript:alert(1)' });

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({
      status: 'invalid',
      errors: { email: contactMessages.emailFormat, jobUrl: contactMessages.jobUrlFormat },
    });
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ['HTML in the name', { name: '<b>Jane</b>' }, 'name'],
    [
      'a script tag in the message',
      { message: 'Hello <script>alert(1)</script> there' },
      'message',
    ],
    [
      'an HTML comment in the message',
      { message: 'Hello <!-- hidden --> there, hiring?' },
      'message',
    ],
    [
      'HTML in the job link',
      { jobUrl: 'https://example.com/<img src=x onerror=alert(1)>' },
      'jobUrl',
    ],
    [
      'a header injection in the email',
      { email: 'jane@example.com\r\nBcc: x@example.com' },
      'email',
    ],
  ])('rejects %s', async (_label, override, field) => {
    const send = vi.spyOn(delivery, 'send');
    const response = await post({ ...valid, ...override });

    expect(response.status).toBe(422);
    const body = (await response.json()) as { errors: Record<string, string> };
    expect(Object.keys(body.errors)).toEqual([field]);
    expect(send).not.toHaveBeenCalled();
  });

  it('rejects values that are not strings instead of coercing them', async () => {
    const response = await post({ ...valid, name: ['Jane'], message: { $gt: '' } });
    expect(response.status).toBe(422);
  });

  it('ignores fields it does not know, such as an attempt to set the recipient', async () => {
    const send = vi.spyOn(delivery, 'send').mockResolvedValue();
    // As text: in an object literal, `__proto__` would set the prototype and not be sent.
    const extra = '"to":"attacker@example.com","__proto__":{"x":1}';
    const response = await post(undefined, {
      raw: JSON.stringify(valid).replace(/}$/, `,${extra}}`),
    });

    expect(response.status).toBe(200);
    expect(send).toHaveBeenCalledExactlyOnceWith(valid);
  });

  it('stops one visitor before the shared daily cap, and says how long to wait', async () => {
    const send = vi.spyOn(delivery, 'send').mockResolvedValue();
    const headers = { 'cf-connecting-ip': newVisitor() };
    // Messages that fail validation never reach delivery, so they do not count.
    expect((await post({ ...valid, email: 'nope' }, { headers })).status).toBe(422);
    for (let sent = 0; sent < mailsPerVisitor; sent += 1) {
      expect((await post(valid, { headers })).status).toBe(200);
    }

    const refused = await post(valid, { headers });
    expect(refused.status).toBe(429);
    const wait = Number(refused.headers.get('retry-after'));
    expect(wait).toBeGreaterThan(mailWindowSeconds - 60);
    expect(await refused.json()).toEqual({ status: 'limited', waitSeconds: wait });
    expect(send).toHaveBeenCalledTimes(mailsPerVisitor);

    // Someone else is not held up.
    expect((await post(valid)).status).toBe(200);
  });

  it('refuses a post from another site with 403', async () => {
    const send = vi.spyOn(delivery, 'send');
    const response = await post(valid, { headers: { origin: 'https://evil.example' } });

    expect(response.status).toBe(403);
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses a request the browser marks as cross-site, even with no Origin', async () => {
    const response = await POST(
      new Request(`${site}/api/contact`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
        body: JSON.stringify(valid),
      }),
    );
    expect(response.status).toBe(403);
  });

  it.each(['null', 'not a url', 'http://localhost:3000.evil.example'])(
    'refuses the Origin %j',
    async (origin) => {
      const response = await post(valid, { headers: { origin } });
      expect(response.status).toBe(403);
    },
  );

  it('accepts a request with no Origin header, as curl sends', async () => {
    vi.spyOn(delivery, 'send').mockResolvedValue();
    const response = await POST(
      new Request(`${site}/api/contact`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(valid),
      }),
    );
    expect(response.status).toBe(200);
  });

  it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', ''])(
    'refuses the content type %j with 415',
    async (type) => {
      const response = await post(valid, { headers: { 'content-type': type } });
      expect(response.status).toBe(415);
    },
  );

  it('refuses a streamed body over the limit without reading all of it', async () => {
    // A chunked upload has no Content-Length, so the size is only known by reading it.
    let pulled = 0;
    const chunk = new TextEncoder().encode('x'.repeat(8 * 1024));
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 100) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const response = await POST(
      new Request(`${site}/api/contact`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        duplex: 'half',
      } as RequestInit),
    );
    expect(response.status).toBe(413);
    // 32 KB is four 8 KB chunks, so reading stopped long before the 100th.
    expect(pulled).toBeLessThan(10);
  });

  it.each(['abc', '-1', '1e9'])('refuses the Content-Length %j with 413', async (length) => {
    const response = await post(valid, { headers: { 'content-length': length } });
    expect(response.status).toBe(413);
  });

  it('refuses a body over the size limit with 413', async () => {
    const response = await post(null, {
      raw: JSON.stringify({ ...valid, message: 'x'.repeat(maxBodyBytes) }),
    });
    expect(response.status).toBe(413);
  });

  it.each([
    ['broken JSON', '{"name": '],
    ['a JSON array', '[]'],
    ['a JSON string', '"hello"'],
    ['JSON null', 'null'],
  ])('refuses %s with 400', async (_label, raw) => {
    const response = await post(null, { raw });
    expect(response.status).toBe(400);
  });

  it('reports a failure without leaking the error when delivery throws', async () => {
    vi.spyOn(delivery, 'send').mockRejectedValue(new Error('SES down: secret detail'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await post(valid);

    expect(response.status).toBe(500);
    expect(await response.text()).not.toMatch(/SES|secret/);
    expect(log).toHaveBeenCalledOnce();
    // The log gets the error's name only, never its message.
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/secret/);
  });
});

// The browser and the endpoint share one set of rules, so whatever the browser rejects the
// endpoint rejects with the same message, and whatever it accepts the endpoint accepts.
describe('browser and endpoint validation agree', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    { name: 'Jane\r\nBcc: victim@example.com' },
    { name: '<b>Jane</b>' },
    { email: 'Jane <jane@example.com>' },
    { jobUrl: 'ftp://example.com/job' },
    { jobUrl: 'http://127.0.0.1/' },
    { message: 'Hello <script>alert(1)</script> there' },
    { message: 'I <3 your test suite, can we talk?' },
    { name: 'Seán O’Brien' },
  ])('agrees on %j', async (override) => {
    vi.spyOn(delivery, 'send').mockResolvedValue();
    const input = { ...valid, ...override };
    const browser = parseContact(input);
    const response = await post(input);

    if (browser.ok) {
      expect(response.status).toBe(200);
    } else {
      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({ status: 'invalid', errors: browser.errors });
    }
  });
});
