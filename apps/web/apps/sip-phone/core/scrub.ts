/**
 * Cleans SIP messages before the phone keeps them for its call history, so a stored log holds
 * no address or secret that points back at the visitor or lets anyone reuse the call.
 *
 * @packageDocumentation
 */

import ipRegex from 'ip-regex';
import type { SipTraffic } from './sip-adapter';

/** What replaces each kind of value the phone hides. */
export const hidden = {
  /** An IPv4 address, such as one in a Via header or an ICE candidate. */
  ipv4: '[IPv4]',
  /** An IPv6 address. */
  ipv6: '[IPv6]',
  /** A browser's mDNS name for its local address, such as `1f0c…-….local`. */
  mdns: '[mDNS].local',
  /** An email address. */
  email: '[email]',
  /** A call token, an ICE password or user fragment, a fingerprint, a key, or credentials. */
  secret: '[hidden]',
} as const;

/** What stands for an address the phone could tell the owner of: who it belongs to. */
export const participants = {
  /** The visitor's browser, from its own SDP and what servers saw it come from. */
  client: '[client]',
  /** The site's SIP bridge, from the Via it adds to what it passes on. */
  bridge: '[bridge]',
  /** The IVR's Asterisk, from its SDP, Contact and Via. */
  asterisk: '[asterisk]',
  /** The far end's server when the browser called it directly, without the bridge. */
  server: '[server]',
  /** The TURN relay, from the browser's relay candidates. */
  relay: '[relay]',
} as const;

/** Who each address in a call belongs to, learned from its messages (see {@link learnAddresses}). */
export type AddressNames = Map<string, (typeof participants)[keyof typeof participants]>;

/** Any IPv4 or IPv6 address, alone. */
const anyAddress = new RegExp(
  `^(?:${ipRegex.v4({ exact: true }).source}|${ipRegex.v6({ exact: true }).source})$`,
);

/**
 * Notes who owns the addresses a SIP message names, where the message says: the browser's
 * candidates and SDP in what it sends, the far end's in what it receives, the bridge's Via in
 * what it passes on. An address keeps the first owner it was given.
 *
 * @param traffic - One SIP message, before it is cleaned.
 * @param names - The call's owners so far, added to.
 * @param far - Who the far end is: Asterisk through the bridge, or a server called directly.
 */
export function learnAddresses(
  traffic: SipTraffic,
  names: AddressNames,
  far: 'asterisk' | 'server' = 'asterisk',
): void {
  const note = (address: string | undefined, owner: keyof typeof participants) => {
    const bare = address?.replace(/^\[|\]$/g, '');
    if (bare !== undefined && anyAddress.test(bare) && !names.has(bare))
      names.set(bare, participants[owner]);
  };
  const text = traffic.text;
  const [head = '', body = ''] = text.split(/\r?\n\r?\n/, 2);
  const lines = head.split(/\r?\n/);
  const response = lines[0]?.startsWith('SIP/2.0 ') ?? false;
  const header = (name: RegExp) =>
    lines.filter((line) => name.test(line)).map((line) => line.slice(line.indexOf(':') + 1).trim());
  const vias = header(/^(?:via|v)\s*:/i).flatMap((value) => value.split(/,(?=\s*SIP\/)/i));
  const viaHost = (via: string | undefined) =>
    /SIP\/2\.0\/\S+\s+(\[[^\]]+\]|[^:;\s]+)/i.exec(via ?? '')?.[1];
  const contactHost = (value: string | undefined) =>
    /sips?:(?:[^@>;]*@)?(\[[^\]]+\]|[^:;>]+)/i.exec(value ?? '')?.[1];
  const sdp = (owner: keyof typeof participants) => {
    for (const match of body.matchAll(/^a=candidate:\S+ \d+ \S+ \d+ (\S+) \d+ typ (\S+)/gim))
      note(match[1], owner === 'client' && match[2] === 'relay' ? 'relay' : owner);
    for (const match of body.matchAll(/^[co]=.*\bIP[46] (\S+)/gim)) note(match[1], owner);
  };
  // What the servers saw the browser's messages come from.
  for (const via of vias) note(/;received=([^;\s,]+)/i.exec(via)?.[1], 'client');
  if (traffic.direction === 'sent') {
    sdp('client');
    note(viaHost(vias[0]), 'client');
  } else if (traffic.direction === 'forwarded') {
    note(viaHost(vias[0]), 'bridge');
  } else if (traffic.direction === 'received') {
    sdp(far);
    note(contactHost(header(/^(?:contact|m)\s*:/i)[0]), far);
    // A request from the far end: its own Via is the last one.
    if (!response) note(viaHost(vias.at(-1)), far);
  }
}

/** SDP attributes whose values are secrets: ICE credentials, the DTLS fingerprint, SDES keys. */
const secretAttributes = /^(a=(?:ice-pwd|ice-ufrag|fingerprint|crypto):).*$/gim;
/** The user fragment some browsers repeat at the end of each candidate line. */
const candidateUfrag = /(\bufrag )\S+/g;
/** A call token in a URL, such as the bridge's `?token=…`. */
const token = /(\btoken=)[^\s&;>"']+/gi;
/** Credentials, and a server's challenge for them, though the phone sends none of its own. */
const authorization = /^((?:proxy-)?authorization:|(?:www|proxy)-authenticate:).*$/gim;
/** A bearer token or a call token anywhere else, such as in an error message. */
const bareToken = /(\bbearer )[^\s"',;]+|\beyJ[\w-]+(?:\.[\w-]+)+/gi;
/** A password or secret that is given by name, such as `password=…` or `"secret": "…"`. */
const namedSecret =
  /((?:password|passwd|secret)["']?\s*[=:]+\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s"',;&]+)/gi;
/** An AWS access key's id, which names the key. */
const awsKeyId = /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g;
/** An email address. A SIP address looks the same but follows `sip:`, and is no one's inbox. */
const email = /(?<![\w.%+:-])[\w.%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}\b/gi;
/** A browser's random `.local` name, which it uses instead of a local address. */
const mdnsName = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.local\b/gi;

/**
 * Hides every IP address, call token, ICE password and user fragment, DTLS fingerprint, SDES
 * key, credential and email address in a SIP message, or in the log or error of a test that
 * placed a call. Secrets go first: a fingerprint's hex pairs can look like an IPv6 address.
 *
 * @param text - One SIP message as it went over the WebSocket.
 * @param names - Who owns which address, from {@link learnAddresses}: those are named, such as
 *   `[client]`, rather than hidden as `[IPv4]`.
 * @returns The message with those values replaced by {@link hidden} markers.
 */
export function scrubSipText(text: string, names?: AddressNames): string {
  const named = (fallback: string) => (address: string) => names?.get(address) ?? fallback;
  return text
    .replace(secretAttributes, `$1${hidden.secret}`)
    .replace(candidateUfrag, `$1${hidden.secret}`)
    .replace(token, `$1${hidden.secret}`)
    .replace(authorization, `$1 ${hidden.secret}`)
    .replace(bareToken, (_match, bearer?: string) => `${bearer ?? ''}${hidden.secret}`)
    .replace(namedSecret, `$1${hidden.secret}`)
    .replace(awsKeyId, hidden.secret)
    .replace(email, hidden.email)
    .replace(mdnsName, hidden.mdns)
    .replace(ipRegex.v6(), named(hidden.ipv6))
    .replace(ipRegex.v4(), named(hidden.ipv4));
}
