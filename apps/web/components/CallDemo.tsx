'use client';

/**
 * The site's browser phone: the phone card (`sip-phone/`) given this site's call tokens, the
 * IVR's number and links to the privacy notice and terms of use.
 *
 * @packageDocumentation
 */

import Link from 'next/link';
import { JsSipAdapter, PhoneCard, PhoneError, type PhoneSession } from '@/sip-phone';
import { z } from '@/lib/zod';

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

/** The IVR's extension on Asterisk; the bridge passes on calls to it and nothing else. */
const ivrUser = 'ivr';

/**
 * Gets a one-time call token and turns it into the session for one call.
 *
 * @param fetcher - `fetch`, replaceable in tests.
 * @returns The session.
 * @throws PhoneError when the site has no token to give.
 */
export async function fetchCallSession(fetcher: typeof fetch = fetch): Promise<PhoneSession> {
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
  return {
    webSocketUrl: url.toString(),
    iceServers: iceServers.map(({ urls, username, credential }) => ({
      urls,
      ...(username === undefined ? {} : { username }),
      ...(credential === undefined ? {} : { credential }),
    })),
    // ADR 0031: the audio always goes through the relay, never a direct path.
    relayOnly: true,
    target: `sip:${ivrUser}@${url.hostname}`,
  };
}

const config = { getSession: () => fetchCallSession() };
const createAdapter = () => new JsSipAdapter();

/** The phone card as the site shows it. */
export function CallDemo() {
  return (
    <PhoneCard
      config={config}
      createAdapter={createAdapter}
      title="Sample IVR"
      footer={
        <p className="m-0">
          Calls are recorded. See the <Link href="/privacy">privacy notice</Link> and{' '}
          <Link href="/terms">terms of use</Link>.
        </p>
      }
    />
  );
}
