# 0006. Register rcalvert.dev and host its DNS on Cloudflare

- Status: accepted (its grey-cloud and Let's Encrypt parts are superseded by [ADR 0008](0008-proxy-the-site-through-cloudflare-with-an-origin-certificate.md))
- Date: 2026-12-15

## Context

The site needs a domain and DNS. The plan originally assumed a Route 53 hosted zone ($0.50 a month). The domain chosen is `rcalvert.dev`.

## Decision

- Register `rcalvert.dev` with Cloudflare Registrar, which sells at cost with no markup on renewals.
- Use Cloudflare's free DNS instead of a Route 53 hosted zone.
- Records that point at the DMZ host (`rcalvert.dev`, `www`, and any TURN hostname) are **DNS-only (grey cloud)**, not proxied. Caddy terminates TLS itself with Let's Encrypt, and TURN over UDP cannot go through Cloudflare's HTTP proxy.
- SES domain verification (DKIM CNAMEs, SPF and DMARC TXT records) lives in the same Cloudflare zone.

## Consequences

- Saves the Route 53 zone fee; total running cost stays about $24 a month plus roughly $12 a year for the domain.
- `.dev` is on the HSTS preload list, so the site is HTTPS-only from the first request. Caddy already serves HTTPS only, and local development stays on `localhost`.
- If Turnstile is turned on later for the contact form, it is in the same Cloudflare account.
- Cloudflare's proxy and WAF stay available if wanted later for the web hostname only; that would need Caddy to switch to the DNS-01 challenge and is a new ADR.
- DNS changes are manual in the Cloudflare dashboard and are recorded in `docs/aws-setup.md` alongside the AWS steps.

## Alternatives considered

- Route 53 for both registration and DNS: one vendor, but higher `.dev` price and a monthly zone fee.
- Proxied (orange cloud) records: free CDN and WAF, but breaks TURN and complicates certificate issuance on the origin.
