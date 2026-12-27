/**
 * Tests of the recent calls list: what its redial buttons offer.
 */

import { render, screen } from '@testing-library/react';
import type { CallRecord } from '@/apps/sip-phone/core/call-history';
import { CallHistory } from '@/apps/sip-phone/components/CallHistory';
import { defaultLabels } from '@/apps/sip-phone/components/labels';

const call = (id: string, target: string, extra: Partial<CallRecord> = {}): CallRecord => ({
  id,
  target,
  startedAt: 1_000,
  endedAt: 8_000,
  result: { kind: 'answered', seconds: 7 },
  log: [],
  ...extra,
});

describe('CallHistory', () => {
  it('offers to call again a call the visitor made, not an app’s call back to them', () => {
    render(
      <CallHistory
        calls={[
          call('back', 'sip:callback@localhost', { incoming: true }),
          call('made', 'sip:ivr@localhost'),
        ]}
        canCall
        onRedial={() => undefined}
        labels={defaultLabels}
      />,
    );
    expect(screen.getByRole('button', { name: 'Call callback@localhost again' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Call ivr@localhost again' })).toBeEnabled();
  });
});
