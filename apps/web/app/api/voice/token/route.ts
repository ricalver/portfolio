/**
 * `POST /api/voice/token`: a call token for the browser phone, which the SIP bridge admits once,
 * and credentials for the TURN relay its audio goes through. Off (404) unless the voice stack is
 * configured, and limited per visitor.
 *
 * @packageDocumentation
 */

import { RateLimiterMemory, RateLimiterRes } from 'rate-limiter-flexible';
import { reply, sameSite, visitorOf } from '@/lib/http';
import { signCallToken, visitorSubject, voiceSettings } from '@/lib/voice/token';
import { turnIceServer } from '@/lib/voice/turn';

/** Tokens one visitor may get per {@link tokenWindowSeconds}. */
export const tokensPerWindow = 5;
/** The window for {@link tokensPerWindow}, in seconds. */
export const tokenWindowSeconds = 60;

const limiter = new RateLimiterMemory({ points: tokensPerWindow, duration: tokenWindowSeconds });

/**
 * Issues one call token.
 *
 * @param request - The incoming request. It has no body.
 * @returns 200 with `token`, `expiresAt`, `bridgeUrl` and `iceServers` (the relay, for
 * relay-only ICE); 404 when voice is off; 403 from another site; 429 with `Retry-After` past the
 * visitor's limit.
 */
export async function POST(request: Request): Promise<Response> {
  const settings = voiceSettings();
  if (!settings.enabled) return reply(404, { status: 'not-found' });
  if (!sameSite(request)) return reply(403, { status: 'forbidden' });

  const visitor = visitorOf(request);
  try {
    await limiter.consume(visitor);
  } catch (refusal) {
    if (!(refusal instanceof RateLimiterRes)) throw refusal;
    const waitSeconds = Math.max(1, Math.ceil(refusal.msBeforeNext / 1000));
    const response = reply(429, { status: 'wait', waitSeconds });
    response.headers.set('Retry-After', String(waitSeconds));
    return response;
  }

  const token = await signCallToken(settings.secret, visitor);
  const subject = visitorSubject(settings.secret, visitor);
  const iceServers = [turnIceServer(settings.turn.secret, settings.turn.urls, subject)];
  return reply(200, { status: 'ok', ...token, bridgeUrl: settings.bridgeUrl, iceServers });
}
