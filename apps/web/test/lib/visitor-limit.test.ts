// @vitest-environment node
/**
 * Unit tests for the per-visitor email limit: how many go through, how long the wait is, and
 * when a visitor may send again.
 *
 * @packageDocumentation
 */

import { mailLimit, mailWindowSeconds, mailsPerVisitor } from '@/lib/visitor-limit';

describe('mailLimit', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('refuses a visitor past the limit for the rest of the window, then lets them back', async () => {
    const limit = mailLimit();
    for (let sent = 0; sent < mailsPerVisitor; sent += 1) {
      expect(await limit.take('192.0.2.1')).toBe(0);
    }
    expect(await limit.take('192.0.2.1')).toBe(mailWindowSeconds);

    // Asking again does not extend the wait.
    await vi.advanceTimersByTimeAsync((mailWindowSeconds - 60) * 1000);
    expect(await limit.take('192.0.2.1')).toBe(60);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await limit.take('192.0.2.1')).toBe(0);
  });

  it('counts each visitor, and each limit, separately', async () => {
    const limit = mailLimit();
    for (let sent = 0; sent <= mailsPerVisitor; sent += 1) await limit.take('192.0.2.1');
    expect(await limit.take('192.0.2.2')).toBe(0);
    expect(await mailLimit().take('192.0.2.1')).toBe(0);
  });
});
