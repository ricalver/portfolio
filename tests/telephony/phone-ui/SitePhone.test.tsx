/**
 * Tests for the site's phone: how a call token becomes a call session, and the links beside
 * the call button.
 *
 * @packageDocumentation
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { usePathname } from 'next/navigation';
import { PhoneError } from '@/apps/sip-phone';
import {
  SitePhone,
  demoAppList,
  fetchCallSession,
  loopbackRelayHelp,
  noWebRtcHelp,
  parseSipAddress,
  sessionFor,
} from '@/components/features/phone/SitePhone';

vi.mock('next/navigation', () => ({ usePathname: vi.fn(() => '/') }));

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
  it('asks for a token by POST and puts it on the bridge URL, with the copy asked for', async () => {
    const fetcher = answering(200, ok);
    const session = await fetchCallSession('ivr', fetcher);
    expect(fetcher).toHaveBeenCalledWith('/api/voice/token', { method: 'POST' });
    expect(session).toEqual({
      webSocketUrl: 'wss://rcalvert.dev/sip?token=a.b.c&copy=1',
      bridgeCopies: true,
      iceServers: ok.iceServers,
      relayOnly: true,
      target: 'sip:ivr@rcalvert.dev',
    });
  });

  it('passes on how long to wait when the visitor is past their limit', async () => {
    const error = await failure(
      fetchCallSession('ivr', answering(429, {}, { 'Retry-After': '17' })),
    );
    expect(error.problem).toBe('busy');
    expect(error.retryAfterSeconds).toBe(17);
  });

  it.each([
    ['the phone is off', answering(404, { status: 'not-found' })],
    ['the answer is not a token', answering(200, { status: 'ok', token: '' })],
    ['the bridge is not a WebSocket', answering(200, { ...ok, bridgeUrl: 'https://x.dev/sip' })],
  ])('says the phone is unavailable when %s', async (_name, fetcher) => {
    expect((await failure(fetchCallSession('ivr', fetcher))).problem).toBe('unavailable');
  });

  it('says the phone is unavailable when the site cannot be reached', async () => {
    const fetcher = vi.fn(() => Promise.reject(new TypeError('offline')));
    const error = await failure(fetchCallSession('ivr', fetcher as unknown as typeof fetch));
    expect(error.problem).toBe('unavailable');
  });
});

describe('parseSipAddress', () => {
  it.each([
    ['sip:ivr@rcalvert.dev', { user: 'ivr', host: 'rcalvert.dev' }],
    ['alice@example.com', { user: 'alice', host: 'example.com' }],
    ['  sip:bob@sip.example.com:7443  ', { user: 'bob', host: 'sip.example.com', port: 7443 }],
  ])('reads %s', async (text, address) => {
    expect(await parseSipAddress(text)).toEqual(address);
  });

  it.each(['', 'example.com', 'sip:', 'not an address', 'http://example.com'])(
    'refuses %j',
    async (text) => {
      expect(await parseSipAddress(text)).toBeUndefined();
    },
  );
});

describe('sessionFor', () => {
  it('calls a demo app through the bridge, with a token', async () => {
    const fetcher = answering(200, ok);
    const session = await sessionFor('sip:ivr@rcalvert.dev', 'rcalvert.dev', fetcher);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(session.relayOnly).toBe(true);
    expect(session.target).toBe('sip:ivr@rcalvert.dev');
  });

  it('calls any other address straight from the browser, without a token or the relay', async () => {
    const fetcher = answering(200, ok);
    const session = await sessionFor('sip:alice@example.com:7443', 'rcalvert.dev', fetcher);
    expect(fetcher).not.toHaveBeenCalled();
    expect(session).toEqual({
      webSocketUrl: 'wss://example.com:7443',
      iceServers: [],
      relayOnly: false,
      direct: true,
      target: 'sip:alice@example.com:7443',
    });
  });

  it('treats a demo app name on another host as another address', async () => {
    const fetcher = answering(200, ok);
    const session = await sessionFor('sip:ivr@example.com', 'rcalvert.dev', fetcher);
    expect(fetcher).not.toHaveBeenCalled();
    expect(session.webSocketUrl).toBe('wss://example.com');
  });

  it('says when the text is not a SIP address', async () => {
    const error = await failure(sessionFor('hello', 'rcalvert.dev', answering(200, ok)));
    expect(error.problem).toBe('bad-address');
  });
});

describe('SitePhone', () => {
  it('offers the sample IVR and links the legal pages beside the call button', async () => {
    const user = userEvent.setup();
    render(<SitePhone bridgeHost="rcalvert.dev" />);
    await user.click(screen.getByRole('button', { name: 'Open the phone' }));
    expect(screen.getByRole('button', { name: 'Call' })).toBeInTheDocument();
    // `sip:` sits before the field, so the field holds the rest.
    expect(screen.getByRole('combobox', { name: 'Address' })).toHaveValue('ivr@rcalvert.dev');
    expect(screen.getByRole('region', { name: 'IVR Demo' })).toBeInTheDocument();
    expect(screen.getByText(/Demo calls are recorded/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'privacy notice' })).toHaveAttribute(
      'href',
      '/privacy',
    );
    expect(screen.getByRole('link', { name: 'terms of use' })).toHaveAttribute('href', '/terms');
    // Those pages have no phone: opened in this tab, they would end the call.
    for (const name of ['privacy notice', 'terms of use']) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('target', '_blank');
    }
  });

  it.each(['/privacy', '/terms'])('stays off %s', (path) => {
    vi.mocked(usePathname).mockReturnValueOnce(path);
    const { container } = render(<SitePhone bridgeHost="rcalvert.dev" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('points a far end without WebRTC to how SIP over WebSocket works and how to set it up', () => {
    render(<>{noWebRtcHelp}</>);
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://www.rfc-editor.org/rfc/rfc7118.html',
      'https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols',
      'https://docs.asterisk.org/Configuration/WebRTC/Configuring-Asterisk-for-WebRTC-Clients/',
    ]);
    for (const link of links) expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('names the pref and links the browser bug when the relay is on a loopback address', () => {
    render(<>{loopbackRelayHelp}</>);
    expect(screen.getByText('media.peerconnection.ice.loopback')).toBeVisible();
    const link = screen.getByRole('link', { name: 'Mozilla bug 1973521' });
    expect(link).toHaveAttribute('href', 'https://bugzilla.mozilla.org/show_bug.cgi?id=1973521');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('lists the demo apps by the bridge host', () => {
    expect(demoAppList('localhost')).toEqual([
      { name: 'Sample IVR', uri: 'sip:ivr@localhost' },
      { name: 'Call return', uri: 'sip:callback@localhost', callsBack: true },
    ]);
  });
});
