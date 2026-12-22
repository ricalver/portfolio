# 0034. Require Cloudflare's client certificate at the origin

- Status: accepted
- Date: 2026-12-22
- Extends: [ADR 0014](0014-proxy-the-site-through-cloudflare-with-an-origin-certificate.md)

## Context

The DMZ security group accepts port 443 only from Cloudflare's IP ranges. Every Cloudflare customer shares those ranges, so someone could point their own Cloudflare zone or Worker at the origin's address and skip this zone's firewall and rate-limit rules.

## Decision

- Turn on **zone-level Authenticated Origin Pulls** with our own client certificate, signed by our own CA. Cloudflare's shared certificate would prove only that a request came through Cloudflare, not through this zone.
- Caddy requires and verifies that certificate for `rcalvert.dev` and `www` (`client_auth` with `require_and_verify`).
- `deploy.sh` copies only the CA certificate from Parameter Store (`/portfolio/aop-ca`). The CA's private key never reaches AWS or the host.
- Before it restarts anything, `deploy.sh` checks that the parameter holds a PEM certificate and runs `caddy validate`, which on its own accepts an empty CA file.

## Consequences

- A connection without the certificate fails in the TLS handshake and never reaches the app.
- Authenticated Origin Pulls must be on in Cloudflare before this is deployed, and must stay on. Otherwise every request fails.
- The client certificate has to be renewed in Cloudflare before it expires.
- A deploy stops early if `/portfolio/aop-ca` is missing or is not a certificate.

## Alternatives considered

- IP ranges only (ADR 0014): simpler, but open to other Cloudflare accounts.
- Cloudflare's shared origin-pull certificate: nothing to renew, but it has the same gap.
- A secret header added by Cloudflare: checked only after the handshake, and one more secret to store and rotate.
