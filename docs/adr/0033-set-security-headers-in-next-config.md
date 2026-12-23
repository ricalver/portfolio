# 0033. Set security headers in next.config.ts

- Status: proposed
- Date: 2026-12-22

## Context

No page sent a Content-Security-Policy (CSP), framing protection, `X-Content-Type-Options`, `Referrer-Policy` or `Permissions-Policy`. All pages except `/tests` are static: Next.js renders them at build time and serves them from its cache, and that should stay so.

## Decision

- **One place:** `headers()` in `next.config.ts`, with the values in `apps/web/lib/security-headers.ts`. They are fixed strings, so pages stay static, and tests can check them without Caddy.
- **Enforced now:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy: strict-origin-when-cross-origin`, and a `Permissions-Policy` that turns off the camera, microphone, screen capture, location, payment and USB.
- **CSP as Report-Only:** browsers log what the policy would block and block nothing. It allows this site only, plus the Cloudflare Web Analytics script that Cloudflare adds to the live pages.
- **Inline scripts stay allowed.** Next.js puts inline scripts in every page. Allowing only those takes a nonce, which makes every page render per request.
- **No `eval`:** zod's one-time `eval` check is turned off (`apps/web/lib/zod.ts`), as it was the only thing on the site the policy objected to. An ESLint rule stops `apps/web` code from importing zod any other way. Development mode allows `eval`, which React's dev tools use.

## Consequences

- The CSP blocks nothing yet. Once enforced, it will stop scripts from other sites, `eval`, plugins, changed base addresses and forms that post elsewhere, but not an injected inline script.
- There is no report endpoint, so visitors' violations are not collected. Instead, every Playwright browser test fails on a violation. Until the policy is enforced, Safari logs a console error on every page saying that the policy has no report address; it is harmless, and the tests ignore it.
- Responses that never reach Next.js, such as errors from Caddy or Cloudflare, do not carry the headers.
- **To enforce the policy:** rename the header to `Content-Security-Policy` after a release has run live with no violations in the browser console.
- **The browser phone (M2d):** `Permissions-Policy` allows `microphone=(self)`, so only this site's own pages can ask for it. `connect-src` lists `'self'` and the SIP bridge's origin, read from `VOICE_BRIDGE_URL` when the site is built (`ws://localhost:8081` when unset). On the live site the bridge is on the site's own origin, which `'self'` covers. `connect-src` also allows `wss:`, because the owner chose to let visitors call any SIP address they type: the browser then connects straight to that address's own server, never through the bridge, Asterisk or the relay. Plain `ws:` stays limited to the bridge's origin. The call's audio plays through `srcObject`, which needs no `media-src`, and CSP does not cover TURN.

## Alternatives considered

- Caddy: also covers its own error responses, but the headers would be missing locally and in CI, where the site runs without Caddy.
- A nonce set in `proxy.ts`: blocks injected inline scripts too, but every page would render per request.
- Hashes through Next.js Subresource Integrity: works with static pages, but it is experimental and covers script files, not the inline scripts.
