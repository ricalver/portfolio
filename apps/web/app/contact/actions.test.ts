/**
 * Unit tests for the contact server action: server-side validation, delivery success and
 * failure, and keeping what the visitor typed.
 *
 * @packageDocumentation
 */

import { delivery } from '@/lib/contact/deliver';
import { sendMessage } from './actions';

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const valid = {
  name: 'Jane Smith',
  email: 'jane@example.com',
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
