/**
 * Tests for the site's phone: how a call token becomes a call session, and the links beside
 * the call button.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import { PhoneError } from '@/sip-phone';
import { CallDemo, fetchCallSession } from './CallDemo';

const ok = {
  status: 'ok',
  token: 'a.b.c',
  expiresAt: 0,
  bridgeUrl: 'wss://rcalvert.dev/sip',
  iceServers: [{ urls: ['turn:turn.rcalvert.dev:3478'], username: '1:v', credential: 'p' }],
};

/** A `fetch` that answers every request with `body` and `status`. */
function answering(status: number, body: unknown, headers: Record<string, string> = {}) {
  const fetcher = vi.fn(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers })),
  );
  return fetcher as unknown as typeof fetch & typeof fetcher;
}

/** The error `promise` fails with. */
async function failure(promise: Promise<unknown>): Promise<PhoneError> {
  const error: unknown = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof PhoneError)) throw new Error('expected a PhoneError');
  return error;
}

describe('fetchCallSession', () => {
  it('asks for a token by POST and puts it on the bridge URL', async () => {
    const fetcher = answering(200, ok);
    const session = await fetchCallSession(fetcher);
    expect(fetcher).toHaveBeenCalledWith('/api/voice/token', { method: 'POST' });
    expect(session).toEqual({
      webSocketUrl: 'wss://rcalvert.dev/sip?token=a.b.c',
      iceServers: ok.iceServers,
      relayOnly: true,
      target: 'sip:ivr@rcalvert.dev',
    });
  });

  it('passes on how long to wait when the visitor is past their limit', async () => {
    const error = await failure(fetchCallSession(answering(429, {}, { 'Retry-After': '17' })));
    expect(error.problem).toBe('busy');
    expect(error.retryAfterSeconds).toBe(17);
  });

  it.each([
    ['the phone is off', answering(404, { status: 'not-found' })],
    ['the answer is not a token', answering(200, { status: 'ok', token: '' })],
    ['the bridge is not a WebSocket', answering(200, { ...ok, bridgeUrl: 'https://x.dev/sip' })],
  ])('says the phone is unavailable when %s', async (_name, fetcher) => {
    expect((await failure(fetchCallSession(fetcher))).problem).toBe('unavailable');
  });

  it('says the phone is unavailable when the site cannot be reached', async () => {
    const fetcher = vi.fn(() => Promise.reject(new TypeError('offline')));
    const error = await failure(fetchCallSession(fetcher as unknown as typeof fetch));
    expect(error.problem).toBe('unavailable');
  });
});

describe('CallDemo', () => {
  it('links the privacy notice and the terms of use beside the call button', () => {
    render(<CallDemo />);
    expect(screen.getByRole('button', { name: 'Call' })).toBeInTheDocument();
    expect(screen.getByText(/Calls are recorded/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'privacy notice' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(screen.getByRole('link', { name: 'terms of use' })).toHaveAttribute('href', '/terms');
  });
});
