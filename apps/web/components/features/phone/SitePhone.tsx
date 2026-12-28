'use client';

/**
 * The site's browser phone: the phone widget (`apps/sip-phone/`) given this site's demo apps, call
 * tokens and words, floating on every page but the legal ones.
 *
 * Calls to a demo app get a one-time token and go through the site's SIP bridge, with their
 * audio through its TURN relay. Any other address is called by the browser directly, over
 * secure WebSocket to that address's own host: the bridge, Asterisk and the relay never carry
 * those calls, so they get no relay either.
 *
 * @packageDocumentation
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  JsSipAdapter,
  PhoneError,
  loopbackRelayBug,
  PhoneWidget,
  type PhoneApp,
  type PhoneSession,
} from '@/apps/sip-phone';
import { z } from '@/lib/zod';
import { callbackSettings, phoneSettings } from '@portfolio/config/voice';

/** The parts of a `POST /api/voice/token` answer the phone uses. */
const tokenReply = z.object({
  token: z.string().min(1),
  bridgeUrl: z.url({ protocol: /^wss?$/ }),
  iceServers: z.array(
    z.object({
      urls: z.union([z.string(), z.array(z.string())]),
      username: z.string().optional(),
      credential: z.string().optional(),
    }),
  ),
});

/**
 * The demo apps' extensions on Asterisk; the bridge passes on calls to these and nothing else.
 * The call return app calls the browser back after the call (ADR 0044).
 */
export const demoApps: readonly { name: string; user: string; callsBack?: true }[] = [
  { name: 'Sample IVR', user: 'ivr' },
  { name: 'Call return', user: callbackSettings.extension, callsBack: true },
];

/** Pages the phone stays off: the legal pages, which should read without a widget over them. */
export const pagesWithoutPhone: readonly string[] = ['/privacy', '/terms'];

/**
 * The demo apps' addresses for a bridge.
 *
 * @param bridgeHost - The bridge's host name, such as `rcalvert.dev`.
 * @returns The apps, the sample IVR first.
 */
export function demoAppList(bridgeHost: string): readonly PhoneApp[] {
  return demoApps.map(({ name, user, callsBack }) => ({
    name,
    uri: `sip:${user}@${bridgeHost}`,
    ...(callsBack === true ? { callsBack } : {}),
  }));
}

/**
 * Gets a one-time call token and turns it into the session for a call to a demo app.
 *
 * @param user - The demo app's extension, such as `ivr`.
 * @param fetcher - `fetch`, replaceable in tests.
 * @param callsBack - True for an app that calls the browser back, such as the call return app.
 * @returns The session.
 * @throws PhoneError when the site has no token to give.
 */
export async function fetchCallSession(
  user: string,
  fetcher: typeof fetch = fetch,
  callsBack = false,
): Promise<PhoneSession> {
  let response: Response;
  try {
    response = await fetcher('/api/voice/token', { method: 'POST' });
  } catch {
    throw new PhoneError('unavailable');
  }
  if (response.status === 429) {
    const wait = Number(response.headers.get('Retry-After'));
    throw new PhoneError('busy', Number.isFinite(wait) && wait > 0 ? wait : undefined);
  }
  if (!response.ok) throw new PhoneError('unavailable');
  const parsed = tokenReply.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new PhoneError('unavailable');
  const { token, bridgeUrl, iceServers } = parsed.data;
  const url = new URL(bridgeUrl);
  url.searchParams.set('token', token);
  // ADR 0042: the bridge's copy of its own leg, for each call's ladder diagram.
  url.searchParams.set('copy', '1');
  return {
    webSocketUrl: url.toString(),
    bridgeCopies: true,
    iceServers: iceServers.map(({ urls, username, credential }) => ({
      urls,
      ...(username === undefined ? {} : { username }),
      ...(credential === undefined ? {} : { credential }),
    })),
    // ADR 0031: the audio always goes through the relay, never a direct path.
    relayOnly: true,
    target: `sip:${user}@${url.hostname}`,
    ...(callsBack ? { callsBack: true } : {}),
  };
}

/** The parts of a SIP address the phone needs, read by JsSIP's own parser. */
export interface SipAddress {
  /** The user part, such as `ivr`. */
  readonly user: string;
  /** The host, such as `example.com`. */
  readonly host: string;
  /** The port, when the address names one. */
  readonly port?: number;
}

/**
 * Reads a SIP address the visitor typed. `sip:` may be left off.
 *
 * @param text - What is in the address field.
 * @returns The address, or `undefined` when it isn't a SIP address with a user and a host.
 */
export async function parseSipAddress(text: string): Promise<SipAddress | undefined> {
  const trimmed = text.trim();
  const withScheme = /^sips?:/i.test(trimmed) ? trimmed : `sip:${trimmed}`;
  const { URI } = await import('jssip');
  const uri = URI.parse(withScheme);
  if (uri === undefined || uri.user === undefined || uri.user === '' || uri.host === '') {
    return undefined;
  }
  const port = uri.port ?? undefined;
  return port === undefined
    ? { user: uri.user, host: uri.host }
    : { user: uri.user, host: uri.host, port };
}

/**
 * Makes the session for a call to `target`: through the bridge for a demo app, otherwise
 * straight from the browser to the address's host.
 *
 * @param target - What is in the address field.
 * @param bridgeHost - The bridge's host name.
 * @param fetcher - `fetch`, replaceable in tests.
 * @returns The session.
 * @throws PhoneError `bad-address` when `target` isn't a SIP address.
 */
export async function sessionFor(
  target: string,
  bridgeHost: string,
  fetcher: typeof fetch = fetch,
): Promise<PhoneSession> {
  const address = await parseSipAddress(target);
  if (address === undefined) throw new PhoneError('bad-address');
  const demo = demoApps.find(({ user }) => user === address.user);
  if (demo !== undefined && address.host.toLowerCase() === bridgeHost.toLowerCase()) {
    return fetchCallSession(demo.user, fetcher, demo.callsBack === true);
  }
  const host = address.port === undefined ? address.host : `${address.host}:${address.port}`;
  return {
    webSocketUrl: `wss://${host}`,
    // The site's relay carries demo calls only, so other calls get no relay.
    iceServers: [],
    relayOnly: false,
    direct: true,
    target: `sip:${address.user}@${host}`,
  };
}

const createAdapter = () => new JsSipAdapter();

/** Where the site's sticky header ends, so the phone grows and moves only below it. */
export const headerBottom = () =>
  document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0;

/** Where to read about browser calls to SIP: the standard, the media side, and a server's setup. */
const webRtcDocs = [
  {
    href: 'https://www.rfc-editor.org/rfc/rfc7118.html',
    name: 'RFC 7118: SIP over WebSocket',
  },
  {
    href: 'https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols',
    name: 'MDN: WebRTC protocols',
  },
  {
    href: 'https://docs.asterisk.org/Configuration/WebRTC/Configuring-Asterisk-for-WebRTC-Clients/',
    name: 'Asterisk: configuring for WebRTC clients',
  },
] as const;

/**
 * Shown when a typed address's server takes no browser calls: what that server would need, and
 * where to read how.
 */
export const noWebRtcHelp = (
  <>
    <p className="m-0">
      A browser can only place SIP calls over secure WebSocket, with WebRTC audio. To take them, the
      far end needs a <code translate="no">wss://</code> SIP endpoint and WebRTC media (ICE and
      DTLS-SRTP).
    </p>
    <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
      {webRtcDocs.map(({ href, name }) => (
        <li key={href}>
          <a href={href} target="_blank" rel="noopener noreferrer">
            {name}
          </a>
        </li>
      ))}
    </ul>
  </>
);

/**
 * Help after a call fails because the relay is on a loopback address, as on a local test stack:
 * Firefox leaves such relays out of calls on purpose, unless a pref turns them back on.
 */
export const loopbackRelayHelp = (
  <p className="m-0">
    Firefox 143 and later skip relays on loopback addresses (
    <a href={loopbackRelayBug} target="_blank" rel="noopener noreferrer">
      Mozilla bug 1973521
    </a>
    ). For a local test stack, set <code translate="no">media.peerconnection.ice.loopback</code> to
    true in <code translate="no">about:config</code>, or give the relay an address that is not
    loopback.
  </p>
);

/** Props of {@link SitePhone}. */
export interface SitePhoneProps {
  /** The SIP bridge's host name, from `VOICE_BRIDGE_URL`. */
  readonly bridgeHost: string;
}

/** What the IVR's main menu offers (apps/ivr/extensions.conf). */
const ivrMenu = [
  { key: '1', does: 'Hear a sample prompt, spoken by Piper text to speech.' },
  { key: '2', does: 'Test your keypad: enter up to eight digits, then press #.' },
  { key: '3', does: 'Echo test: speak and hear yourself. Press # to go back.' },
  { key: '4', does: 'DTMF echo app: it names each key you press. Press 0 to go back.' },
] as const;

/**
 * The phone widget as the site shows it, or nothing on the legal pages.
 *
 * @param props - See {@link SitePhoneProps}.
 */
export function SitePhone({ bridgeHost }: SitePhoneProps) {
  const pathname = usePathname();
  if (pagesWithoutPhone.includes(pathname)) return null;
  return (
    <PhoneWidget
      config={{ getSession: (target) => sessionFor(target, bridgeHost) }}
      createAdapter={createAdapter}
      apps={demoAppList(bridgeHost)}
      historyMinutes={phoneSettings.historyMinutes}
      topInset={headerBottom}
      title="IVR Demo"
      about={
        <>
          <p className="m-0">
            This phone runs in your browser. It calls a small Asterisk IVR over WebRTC: SIP through
            a bridge that admits one call per token, and audio through a TURN relay that can reach
            Asterisk and nothing else.
          </p>
          <p className="m-0">
            You can also type any SIP address. Your browser then calls that address&apos;s own
            server over secure WebSocket, without this site&apos;s bridge or relay, so it works only
            where that server takes WebSocket calls.
          </p>
          <p className="m-0 text-sm">
            Ring: Joseph SARDIN,{' '}
            <a
              href="https://bigsoundbank.com/licenses.html"
              target="_blank"
              rel="noopener noreferrer"
            >
              BigSoundBank.com
            </a>
            .
          </p>
        </>
      }
      help={
        <>
          <p className="m-0">
            Pick an app, press Call and allow the microphone. Once the IVR answers, press its keys
            on the dial pad or type them.
          </p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {ivrMenu.map(({ key, does }) => (
              <li key={key}>
                <kbd className="font-mono">{key}</kbd> {does}
              </li>
            ))}
          </ul>
        </>
      }
      problemHelp={{ 'no-webrtc': noWebRtcHelp, 'loopback-relay': loopbackRelayHelp }}
      // The owner's ring for the call return app's callback; the M4A is for Safari, which has no
      // Vorbis.
      ringTone={['/sounds/sip-phone-ring.ogg', '/sounds/sip-phone-ring.m4a']}
      footer={
        <p className="m-0">
          {/* In a new tab: those pages have no phone, so going there would drop the call. */}
          Demo calls are recorded. See the{' '}
          <Link href="/privacy" target="_blank">
            privacy notice
          </Link>{' '}
          and{' '}
          <Link href="/terms" target="_blank">
            terms of use
          </Link>
          .
        </p>
      }
    />
  );
}
