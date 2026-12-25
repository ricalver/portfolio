/**
 * Tests for the call history's records and how they are stored.
 *
 * @packageDocumentation
 */

import {
  historyStorageKey,
  loadHistory,
  logMessage,
  maxHistoryCalls,
  maxMessageLength,
  nextExpiry,
  pruneHistory,
  saveHistory,
  type CallRecord,
} from '@/apps/sip-phone/core/call-history';
import { hidden } from '@/apps/sip-phone/core/scrub';

const minute = 60_000;
const lifetime = 30 * minute;

/** A finished call that ended at `endedAt`. */
const call = (id: string, endedAt: number): CallRecord => ({
  id,
  target: 'sip:ivr@example.com',
  startedAt: endedAt - 5_000,
  endedAt,
  result: { kind: 'answered', seconds: 4 },
  log: [{ direction: 'sent', text: 'INVITE sip:ivr@example.com SIP/2.0', at: 12 }],
});

describe('logMessage', () => {
  it('cleans the message, ends its lines with \\n and drops the blank end', () => {
    const logged = logMessage(
      { direction: 'received', text: 'SIP/2.0 200 OK\r\nVia: x;received=203.0.113.7\r\n\r\n' },
      40.4,
    );
    expect(logged).toEqual({
      direction: 'received',
      text: `SIP/2.0 200 OK\nVia: x;received=${hidden.ipv4}`,
      at: 40,
    });
  });

  it('cuts a message that is too long', () => {
    const logged = logMessage({ direction: 'sent', text: 'x'.repeat(maxMessageLength + 50) }, 0);
    expect(logged.text).toHaveLength(maxMessageLength);
  });
});

describe('pruneHistory', () => {
  const now = 100 * minute;

  it('keeps the calls inside their lifetime, newest first', () => {
    const calls = [call('old', now - lifetime), call('a', now - 20 * minute), call('b', now)];
    expect(pruneHistory(calls, now, lifetime).map(({ id }) => id)).toEqual(['b', 'a']);
  });

  it('keeps only the newest calls past the limit', () => {
    const calls = Array.from({ length: maxHistoryCalls + 5 }, (_, i) => call(`${i}`, now - i));
    const kept = pruneHistory(calls, now, lifetime);
    expect(kept).toHaveLength(maxHistoryCalls);
    expect(kept[0]?.id).toBe('0');
  });

  it('drops a call that claims to end in the future', () => {
    expect(pruneHistory([call('later', now + minute)], now, lifetime)).toEqual([]);
  });
});

describe('nextExpiry', () => {
  it('is when the oldest call runs out', () => {
    expect(nextExpiry([call('a', 5 * minute), call('b', 2 * minute)], lifetime)).toBe(
      2 * minute + lifetime,
    );
    expect(nextExpiry([], lifetime)).toBeUndefined();
  });
});

describe('loadHistory and saveHistory', () => {
  afterEach(() => window.sessionStorage.clear());

  it('reads back what it stored, including a call that skipped the bridge', () => {
    const calls = [call('a', 10 * minute), { ...call('b', 9 * minute), direct: true as const }];
    saveHistory(window.sessionStorage, calls);
    expect(loadHistory(window.sessionStorage, 11 * minute, lifetime)).toEqual(calls);
  });

  it('clears the stored copy once every call has run out', () => {
    saveHistory(window.sessionStorage, [call('a', 10 * minute)]);
    expect(loadHistory(window.sessionStorage, 10 * minute + lifetime, lifetime)).toEqual([]);
    expect(window.sessionStorage.getItem(historyStorageKey)).toBeNull();
  });

  it('drops malformed entries and cleans stored text again', () => {
    window.sessionStorage.setItem(
      historyStorageKey,
      JSON.stringify([
        { id: 'broken' },
        'not a call',
        {
          ...call('a', 10 * minute),
          log: [
            { direction: 'sent', text: 'c=IN IP4 198.51.100.20', at: 1 },
            { direction: 'sideways', text: 'x', at: 2 },
          ],
        },
      ]),
    );
    const [only, ...rest] = loadHistory(window.sessionStorage, 11 * minute, lifetime);
    expect(rest).toEqual([]);
    expect(only?.log).toEqual([{ direction: 'sent', text: `c=IN IP4 ${hidden.ipv4}`, at: 1 }]);
  });

  it('keeps the bridge’s copies, and drops a message that went no known way', () => {
    const stored = {
      ...call('a', 10 * minute),
      log: [
        { direction: 'forwarded', text: 'INVITE sip:ivr@example.com SIP/2.0', at: 3 },
        { direction: 'refused', text: '', at: 4, status: 403 },
        { direction: 'sideways', text: 'x', at: 5 },
      ],
    };
    window.sessionStorage.setItem(historyStorageKey, JSON.stringify([stored]));
    expect(loadHistory(window.sessionStorage, 11 * minute, lifetime)[0]?.log).toEqual([
      { direction: 'forwarded', text: 'INVITE sip:ivr@example.com SIP/2.0', at: 3 },
      { direction: 'refused', text: '', at: 4, status: 403 },
    ]);
  });

  it('starts empty when the stored copy is not JSON', () => {
    window.sessionStorage.setItem(historyStorageKey, '{oops');
    expect(loadHistory(window.sessionStorage, 0, lifetime)).toEqual([]);
  });

  it('carries on when storage refuses to write', () => {
    const full = {
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
      removeItem: () => undefined,
    } as unknown as Storage;
    expect(() => saveHistory(full, [call('a', 0)])).not.toThrow();
  });
});
