/**
 * Unit tests for the no-JavaScript contact server action: server-side validation, delivery success and
 * failure, and keeping what the visitor typed.
 *
 * @packageDocumentation
 */

import { delivery } from '@/lib/contact/deliver';
import { parseContact } from '@/lib/contact/schema';
import { mailsPerVisitor } from '@/lib/visitor-limit';
import { POST } from '@/app/api/contact/route';
import { sendMessage } from '@/app/contact/actions';

let visitors = 0;
let visitor = '';
vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers({ 'cf-connecting-ip': visitor })),
}));

// Each test is a visitor of its own, so one test's sends never count against another's limit.
beforeEach(() => {
  visitor = `2001:db8:1:${(visitors += 1).toString(16)}::1`;
});

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const valid = {
  name: 'Jane Smith',
  email: 'jane@example.com',
  jobUrl: '',
  message: 'We have a senior SDET role on our voice team.',
};

describe('sendMessage server action', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates on the server even when the client is bypassed', async () => {
    const send = vi.spyOn(delivery, 'send');
    const state = await sendMessage({ status: 'idle' }, form({ ...valid, email: 'nope' }));

    expect(state).toMatchObject({
      status: 'invalid',
      errors: { email: 'Enter an email address like name@example.com.' },
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('hands the trimmed message to delivery and reports it sent', async () => {
    const send = vi.spyOn(delivery, 'send').mockResolvedValue();
    const state = await sendMessage({ status: 'idle' }, form({ ...valid, name: ' Jane Smith ' }));

    expect(state).toEqual({ status: 'sent' });
    expect(send).toHaveBeenCalledExactlyOnceWith(valid);
  });

  it('reports a failure without leaking the error when delivery throws', async () => {
    vi.spyOn(delivery, 'send').mockRejectedValue(new Error('SES down'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const state = await sendMessage({ status: 'idle' }, form(valid));

    expect(state).toMatchObject({ status: 'failed' });
    expect(log).toHaveBeenCalledOnce();
  });
});

describe('sendMessage limits each visitor', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shares one count with the endpoint, and keeps the text of a refused message', async () => {
    const send = vi.spyOn(delivery, 'send').mockResolvedValue();
    for (let sent = 1; sent < mailsPerVisitor; sent += 1) {
      expect(await sendMessage({ status: 'idle' }, form(valid))).toEqual({ status: 'sent' });
    }
    const viaEndpoint = await POST(
      new Request('http://localhost:3000/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'cf-connecting-ip': visitor },
        body: JSON.stringify(valid),
      }),
    );
    expect(viaEndpoint.status).toBe(200);

    const refused = await sendMessage({ status: 'idle' }, form(valid));
    expect(refused).toEqual({ status: 'limited', values: valid });
    expect(send).toHaveBeenCalledTimes(mailsPerVisitor);
  });
});

describe('sendMessage keeps what the visitor typed', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('echoes the raw values back when validation fails', async () => {
    const state = await sendMessage({ status: 'idle' }, form({ ...valid, message: 'hi' }));
    expect(state).toMatchObject({ status: 'invalid', values: { ...valid, message: 'hi' } });
  });

  it('echoes the raw values back when delivery fails', async () => {
    vi.spyOn(delivery, 'send').mockRejectedValue(new Error('SES down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const state = await sendMessage({ status: 'idle' }, form(valid));
    expect(state).toEqual({ status: 'failed', values: valid });
  });
});

// The form and the server action share one schema, so a payload the browser rejects must be
// rejected by the server with the same message, and the other way round. This is the check that
// someone bypassing the form (curl, a disabled script) gets no further than a visitor would.
describe('client and server validation agree', () => {
  const payloads = [
    { name: 'Jane\r\nBcc: victim@example.com' },
    { name: '<b>Jane</b>' },
    { name: 'Jane‮txt.exe' },
    { email: 'jane@example.com\r\nBcc: victim@example.com' },
    { email: 'Jane <jane@example.com>' },
    { message: 'Hello <script>alert(1)</script> there' },
    { message: 'Invoice attached: report‮fdp.exe' },
    { message: 'A message with a \u0000 null byte' },
    { message: 'I <3 your test suite, can we talk?' },
    { name: 'Seán O’Brien' },
  ];

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(payloads)('agrees on %j', async (override) => {
    vi.spyOn(delivery, 'send').mockResolvedValue();
    const input = { ...valid, ...override };
    const client = parseContact(input);
    const server = await sendMessage({ status: 'idle' }, form(input));

    if (client.ok) {
      expect(server).toEqual({ status: 'sent' });
    } else {
      expect(server).toMatchObject({ status: 'invalid', errors: client.errors });
    }
  });
});
