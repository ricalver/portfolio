# 0024. Speak HTTP/1.1 between Cloudflare and Caddy

- Status: accepted
- Date: 2026-12-22

## Context

On the live site, a path with a lone `%`, such as `/%` or `/contact/%`, returned Cloudflare's 520 page ("web server returned an unknown error") instead of a client error.

Caddy is built on Go's HTTP server, which rejects a path it cannot decode before any Caddy handler or Next.js sees it. How it rejects depends on the protocol, tested with Caddy 2.11.9 and this repo's Caddyfile:

| Protocol to Caddy | Answer to `/%`                               |
| ----------------- | -------------------------------------------- |
| HTTP/2            | Stream reset (`PROTOCOL_ERROR`), no response |
| HTTP/1.1          | `400 Bad Request`                            |

Cloudflare [uses HTTP/2 to the origin by default](https://developers.cloudflare.com/speed/optimization/protocol/http2-to-origin/) when the origin offers it. It got a reset instead of a response, so it reported a 520. Caddy's access log has no entry for these requests in either case.

## Decision

Caddy offers only HTTP/1.1 (`protocols h1`).

## Consequences

- Malformed paths get a 400. A `@smoke` test checks this after each deploy, through Cloudflare.
- Visitors are unaffected: Cloudflare still serves them HTTP/2 and HTTP/3.
- Cloudflare opens more connections to Caddy instead of multiplexing requests over one. At this site's traffic that does not matter.
- WebSockets, planned for the browser phone, work over HTTP/1.1. gRPC to the origin would need HTTP/2 back.

## Alternatives considered

- Turn off "HTTP/2 to Origin" in the Cloudflare dashboard: should have the same effect, but the setting would live outside the repo.
- A Cloudflare rule that blocks such paths: one more rule to maintain, and it treats the symptom.
- Accept the 520: harmless to visitors, but it reports a bad request as a server failure.
