/**
 * Tests for the ladder diagram of a finished call.
 *
 * @packageDocumentation
 */

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { appLegType } from '@/apps/sip-phone/core/sip-flow';
import { CallFlow } from '@/apps/sip-phone/components/CallFlow';
import { defaultLabels } from '@/apps/sip-phone/components/labels';
import type { LoggedMessage } from '@/apps/sip-phone/core/call-history';
import type { FlowRoute } from '@/apps/sip-phone/core/sip-flow';

const log = [
  {
    direction: 'sent' as const,
    text: 'INVITE sip:ivr@localhost SIP/2.0\nCall-ID: a1\nCSeq: 1 INVITE\n\nv=0\nc=IN IP4 [IPv4]',
    at: 210,
  },
  {
    direction: 'received' as const,
    text: 'SIP/2.0 100 Trying\nCall-ID: a1\nCSeq: 1 INVITE',
    at: 260,
  },
  { direction: 'received' as const, text: 'SIP/2.0 200 OK\nCall-ID: a1\nCSeq: 1 INVITE', at: 1420 },
  {
    direction: 'sent' as const,
    text: 'ACK sip:ivr@localhost SIP/2.0\nCall-ID: a1\nCSeq: 1 ACK',
    at: 1430,
  },
];

const setUp = (messages: readonly LoggedMessage[] = log, route: FlowRoute = { kind: 'bridge' }) => {
  const user = userEvent.setup();
  render(<CallFlow log={messages} address="ivr@localhost" route={route} labels={defaultLabels} />);
  const ladder = screen.getByRole('list', { name: 'SIP flow of the call to ivr@localhost' });
  const arrow = (name: RegExp) => within(ladder).getByRole('button', { name });
  return { user, ladder, arrow };
};

describe('CallFlow', () => {
  it('draws the call’s audio after the ACK, with its codec and the relay', () => {
    const answered = log.map((each) =>
      each.text.startsWith('SIP/2.0 200')
        ? {
            ...each,
            text: `${each.text}\n\nv=0\nm=audio 4000 RTP/SAVPF 111\na=rtpmap:111 opus/48000/2`,
          }
        : each.text.startsWith('INVITE')
          ? { ...each, text: `${each.text}\na=candidate:1 1 udp 1 [IPv4] 3478 typ relay` }
          : each,
    );
    const { ladder } = setUp(answered);
    const rows = within(ladder).getAllByRole('listitem');
    expect(rows).toHaveLength(5);
    expect(rows[4]).toHaveTextContent('RTP audio, opus/48000/2, through the relay');
  });

  it('lists one arrow per message, with its time, label and direction', () => {
    const { ladder } = setUp();
    expect(
      within(ladder)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      '+0.2 s, INVITE, Browser to Bridge',
      '+0.3 s, 100 Trying, Bridge to Browser',
      '+1.4 s, 200 OK, Bridge to Browser',
      '+1.4 s, ACK, Browser to Bridge',
    ]);
  });

  it('lights up a request with its responses while one of them is pointed at', async () => {
    const { user, arrow } = setUp();
    await user.hover(arrow(/200 OK/));
    expect(arrow(/INVITE/)).toHaveAttribute('data-related', 'true');
    expect(arrow(/100 Trying/)).toHaveAttribute('data-related', 'true');
    expect(arrow(/ACK/)).toHaveAttribute('data-related', 'false');
    await user.unhover(arrow(/200 OK/));
    expect(arrow(/INVITE/)).toHaveAttribute('data-related', 'false');
  });

  it('opens a chosen message’s headers, SDP and raw text, and closes them again', async () => {
    const { user, arrow } = setUp();
    expect(screen.getByText(defaultLabels.flowChoose)).toBeInTheDocument();
    await user.click(arrow(/INVITE/));
    expect(arrow(/INVITE/)).toHaveAttribute('aria-pressed', 'true');
    const details = screen.getByRole('region', { name: 'INVITE details' });
    const table = within(details).getByRole('table');
    expect(within(table).getByRole('rowheader', { name: 'CSeq' })).toBeInTheDocument();
    expect(within(table).getByRole('cell', { name: '1 INVITE' })).toBeInTheDocument();
    await user.click(within(details).getByRole('tab', { name: 'SDP' }));
    expect(within(details).getByText(/c=IN IP4 \[IPv4\]/)).toBeInTheDocument();
    await user.click(within(details).getByRole('tab', { name: 'Raw' }));
    expect(within(details).getByText(/^INVITE sip:ivr@localhost SIP\/2\.0/)).toBeInTheDocument();

    await user.click(arrow(/100 Trying/));
    const trying = screen.getByRole('region', { name: '100 Trying details' });
    await user.click(within(trying).getByRole('tab', { name: 'SDP' }));
    expect(within(trying).getByText(defaultLabels.flowNoSdp)).toBeInTheDocument();
    await user.click(arrow(/100 Trying/));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('works from the keyboard', async () => {
    const { user, arrow } = setUp();
    await user.tab();
    expect(arrow(/INVITE/)).toHaveFocus();
    expect(arrow(/INVITE/)).toHaveAttribute('data-related', 'true');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: 'INVITE details' })).toBeInTheDocument();
  });

  it('names the far end’s own server on a call that skipped the bridge', () => {
    const { ladder } = setUp(log, { kind: 'direct' });
    expect(within(ladder).getAllByRole('button')[0]).toHaveTextContent(
      '+0.2 s, INVITE, Browser to Server',
    );
  });

  it('draws the bridge’s copy between the bridge and Asterisk, and marks a refusal', async () => {
    const copied = [
      log[0]!,
      { direction: 'forwarded' as const, text: log[0]!.text, at: 212 },
      log[1]!,
      { direction: 'sent' as const, text: 'BYE sip:x SIP/2.0\nCall-ID: zz\nCSeq: 2 BYE', at: 3000 },
      { direction: 'refused' as const, text: '', at: 3001, status: 481 },
      {
        direction: 'received' as const,
        text: 'SIP/2.0 481 Nope\nCall-ID: zz\nCSeq: 2 BYE',
        at: 3002,
      },
    ];
    const { user, ladder, arrow } = setUp(copied);
    expect(
      within(ladder)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      '+0.2 s, INVITE, Browser to Bridge',
      '+0.2 s, INVITE, Bridge to Asterisk',
      '+0.3 s, 100 Trying, Asterisk to Browser',
      '+3.0 s, BYE, Browser to Bridge',
      '+3.0 s, Refused, 481, Bridge✕',
      '+3.0 s, 481 Nope, Bridge to Browser',
    ]);
    await user.click(arrow(/Refused/));
    expect(
      within(screen.getByRole('region', { name: 'Refused, 481 details' })).getByText(
        defaultLabels.flowRefusedHelp,
      ),
    ).toBeInTheDocument();
  });

  it('draws the IVR’s call to an app in an App lane, from Asterisk’s summary', async () => {
    const summary = (body: string) =>
      `MESSAGE sip:v@x.invalid SIP/2.0\nCall-ID: a1\nCSeq: 9 MESSAGE\nContent-Type: ${appLegType}\n\n${body}`;
    const { user, ladder, arrow } = setUp([
      log[0]!,
      { direction: 'received' as const, text: summary('event=invite'), at: 4000 },
      {
        direction: 'received' as const,
        text: summary('event=answered&ring=200&talk=3000&by=app'),
        at: 7300,
      },
    ]);
    const names = within(ladder)
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(names).toContain('+4.0 s, INVITE, Asterisk to App');
    expect(names).toContain('+7.2 s, BYE, App to Asterisk');
    await user.click(arrow(/BYE, App to Asterisk/));
    const details = screen.getByRole('region', { name: 'BYE details' });
    expect(within(details).getByText(defaultLabels.flowAppHelp)).toBeVisible();
    expect(within(details).getByText('event=answered&ring=200&talk=3000&by=app')).toBeVisible();
  });

  it('says so when the call sent no SIP', () => {
    render(
      <CallFlow
        log={[]}
        address="ivr@localhost"
        route={{ kind: 'bridge' }}
        labels={defaultLabels}
      />,
    );
    expect(screen.getByText(defaultLabels.emptyLog)).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
