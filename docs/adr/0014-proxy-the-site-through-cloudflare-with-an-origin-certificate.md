# 0014. Proxy the site through Cloudflare with an origin certificate

- Status: accepted
- Date: 2026-12-17
- Extended by: [ADR 0034](0034-require-cloudflares-client-certificate-at-the-origin.md) (client certificate from Cloudflare)
- Supersedes: the gray-cloud and Let's Encrypt parts of [ADR 0006](0006-register-domain-and-dns-on-cloudflare.md)

## Context

ADR 0006 planned DNS-only records and Let's Encrypt on the origin. During the AWS setup a stronger and simpler option fit the budget: with Cloudflare in front, the origin can refuse every connection that does not come from Cloudflare, and Caddy no longer has to obtain or renew certificates.

## Decision

- `rcalvert.dev` and `www` are **proxied** (orange cloud). SSL/TLS mode is Full (strict), with Always Use HTTPS and TLS 1.2 minimum.
- Caddy serves a **Cloudflare Origin CA certificate** (15-year) for `rcalvert.dev` and `*.rcalvert.dev`, loaded from Parameter Store (`/portfolio/origin-cert`, `/portfolio/origin-key`). No port 80, no ACME.
- The DMZ security group accepts TCP 443 **only from Cloudflare's IPv4 ranges**, kept in a managed prefix list in the CloudFormation template.
- The future TURN hostname stays DNS-only, because Cloudflare's proxy does not carry UDP. The SIP WebSocket can stay on the proxied hostname.

## Consequences

- The server cannot be reached directly by IP; scans and floods hit Cloudflare first.
- No certificate renewals to monitor. The origin certificate is only trusted by Cloudflare, so the site cannot be served without the proxy.
- Cloudflare's IP list changes rarely; when it does, the prefix list in `deploy/aws/portfolio.yaml` must be updated.
- The TURN port range, when added, is the only part of the DMZ host open to the whole internet.

## Alternatives considered

- DNS-only with Let's Encrypt (ADR 0006): no Cloudflare dependency, but the origin is exposed to everyone and needs port 80 or a DNS API token for renewals.
- Cloudflare Tunnel: no public IP for HTTPS, but cannot carry WebRTC/TURN media, and the host still needs a public address for outbound traffic without a NAT gateway.
