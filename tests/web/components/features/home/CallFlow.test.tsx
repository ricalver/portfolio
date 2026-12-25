/**
 * Unit tests for the call ladder: an accessible description in message order, and a valid
 * SIP dialog.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import { CallFlow, callMessages } from '@/components/features/home/CallFlow';

describe('CallFlow', () => {
  it('is one labeled image whose description names every message in order', () => {
    render(<CallFlow />);
    const image = screen.getByRole('img', { name: /A SIP call between a caller and an IVR/ });
    const description = image.querySelector('desc')?.textContent ?? '';

    let cursor = 0;
    for (const message of callMessages) {
      const at = description.indexOf(message.label, cursor);
      expect(at, `"${message.label}" should follow position ${cursor}`).toBeGreaterThanOrEqual(0);
      cursor = at + message.label.length;
    }
  });

  it('follows a valid SIP dialog: INVITE first, then provisional, final, ACK, BYE', () => {
    expect(callMessages.map((m) => m.label)).toEqual([
      'INVITE',
      '100 Trying',
      '180 Ringing',
      '200 OK',
      'ACK',
      'BYE',
      '200 OK',
    ]);
    const requests = callMessages.filter((m) => m.kind === 'request');
    expect(requests.every((m) => m.from === 'caller')).toBe(true);
  });
});
