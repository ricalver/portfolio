/**
 * Cleans SIP messages before the phone keeps them for its call history, so a stored log holds
 * no address or secret that points back at the visitor or lets anyone reuse the call.
 *
 * @packageDocumentation
 */

import ipRegex from 'ip-regex';

/** What replaces each kind of value the phone hides. */
export const hidden = {
  /** An IPv4 address, such as one in a Via header or an ICE candidate. */
  ipv4: '[IPv4]',
  /** An IPv6 address. */
  ipv6: '[IPv6]',
  /** A browser's mDNS name for its local address, such as `1f0c…-….local`. */
  mdns: '[mDNS].local',
  /** A call token, an ICE password or user fragment, a fingerprint, a key, or credentials. */
  secret: '[hidden]',
} as const;

/** SDP attributes whose values are secrets: ICE credentials, the DTLS fingerprint, SDES keys. */
const secretAttributes = /^(a=(?:ice-pwd|ice-ufrag|fingerprint|crypto):).*$/gim;
/** The user fragment some browsers repeat at the end of each candidate line. */
const candidateUfrag = /(\bufrag )\S+/g;
/** A call token in a URL, such as the bridge's `?token=…`. */
const token = /(\btoken=)[^\s&;>"']+/gi;
/** Credentials a server could ask for, though the phone sends none of its own. */
const authorization = /^((?:proxy-)?authorization:).*$/gim;
/** A browser's random `.local` name, which it uses instead of a local address. */
const mdnsName = /\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.local\b/gi;

/**
 * Hides every IP address, call token, ICE password and user fragment, DTLS fingerprint, SDES
 * key and credential in a SIP message. Secrets go first: a fingerprint's hex pairs can look
 * like an IPv6 address.
 *
 * @param text - One SIP message as it went over the WebSocket.
 * @returns The message with those values replaced by {@link hidden} markers.
 */
export function scrubSipText(text: string): string {
  return text
    .replace(secretAttributes, `$1${hidden.secret}`)
    .replace(candidateUfrag, `$1${hidden.secret}`)
    .replace(token, `$1${hidden.secret}`)
    .replace(authorization, `$1 ${hidden.secret}`)
    .replace(mdnsName, hidden.mdns)
    .replace(ipRegex.v6(), hidden.ipv6)
    .replace(ipRegex.v4(), hidden.ipv4);
}
