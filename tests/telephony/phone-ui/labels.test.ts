import {
  defaultLabels,
  formatDuration,
  outcomeText,
  statusText,
} from '@/apps/sip-phone/components/labels';

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [5.9, '0:05'],
    [65, '1:05'],
    [3_725, '1:02:05'],
    [-3, '0:00'],
  ])('shows %s seconds as %s', (seconds, text) => {
    expect(formatDuration(seconds)).toBe(text);
  });
});

describe('outcomeText', () => {
  it('leaves out the wait when the server did not say how long', () => {
    expect(outcomeText({ kind: 'failed', problem: 'busy' }, defaultLabels)).toBe(
      'The phone is busy.',
    );
  });

  it('formats the wait', () => {
    expect(
      outcomeText({ kind: 'failed', problem: 'busy', retryAfterSeconds: 1_200 }, defaultLabels),
    ).toBe('The phone is busy. Try again in 1,200 seconds.');
  });
});

describe('statusText', () => {
  it('says only that the call failed, since the banner says why', () => {
    expect(
      statusText({ status: 'idle', last: { kind: 'failed', problem: 'busy' } }, defaultLabels),
    ).toBe('Call failed.');
  });

  it('says how the last call ended', () => {
    expect(statusText({ status: 'idle', last: { kind: 'ended', by: 'you' } }, defaultLabels)).toBe(
      'Call ended.',
    );
  });
});
