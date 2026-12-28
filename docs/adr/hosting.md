# Hosting and deploys

## 0002 Two EC2 hosts with Docker Compose

Two always-on Graviton (arm64) instances in one VPC run Docker Compose, for about $24 a month against a $40 ceiling:

- **DMZ host**, in a public subnet with an Elastic IP: Caddy, Next.js, the SIP bridge and coturn.
- **Private host**, with no public IP: Asterisk and its speech services (planned for M3).

There is no load balancer or NAT gateway, which saves about $50 a month. The DMZ host does both jobs, so it is a single point of failure, which is acceptable for a portfolio. Two hosts rather than one, because the boundary between them is what the security tests prove.

## 0003 Deploys through GHCR, OIDC and Systems Manager

GitHub Actions pushes images to GitHub Container Registry, assumes an AWS role through OIDC, and deploys with Systems Manager Run Command. No SSH port is open and no AWS key is stored in GitHub. The role trusts only this repo's `production` environment and can only run commands on the tagged instances. A `@smoke` Playwright run checks the live site after each deploy.

## 0006 Domain and DNS on Cloudflare

`rcalvert.dev` is registered with Cloudflare, which sells at cost, and uses its free DNS. SES verification records live in the same zone. DNS changes are made by hand and recorded in the AWS setup guide. `.dev` is on the HSTS preload list, so the site is HTTPS-only.

## 0013 AWS resources in CloudFormation

One template defines the network, security groups, IAM roles, instance, Elastic IP and, optionally, the SES identity and OIDC provider, so a rebuild is one command and changes are reviewed in pull requests. Resources first made by hand can be adopted through parameters. Secrets never go in the template: a script writes them to Parameter Store. Cloudflare stays manual.

## 0014 Site proxied through Cloudflare

`rcalvert.dev` and `www` are proxied in Full (strict) mode, and the DMZ security group accepts port 443 only from Cloudflare's IPv4 ranges. Scans and floods hit Cloudflare first.

- Caddy serves a 15-year Cloudflare Origin CA certificate from Parameter Store. There is no port 80 and no ACME. Only Cloudflare trusts that certificate, so the site can't be served without the proxy.
- When Cloudflare's IP list changes, the prefix list in the template must be updated.
- The TURN hostname stays DNS-only, because the proxy doesn't carry UDP.

## 0015 The host runs pinned files

Each push to `main` tells the DMZ host to download its compose file, Caddyfile and deploy script from GitHub **at the deployed commit**, then run the image tagged with that commit. What runs is exactly what was reviewed, and the host keeps no checkout or Git credentials.

- The GHCR package is public, so the host pulls without a token. The workflow fails early if it isn't.
- Images are arm64 only. An x86 host would need multi-arch builds.
- Rollback is rerunning the workflow on an earlier commit, or `.env.previous` on the host.

## 0034 Cloudflare's client certificate at the origin

Every Cloudflare customer shares the IP ranges in ADR 0014, so someone could aim their own zone at the origin and skip this zone's firewall rules. Caddy therefore requires a client certificate signed by our own CA (zone-level Authenticated Origin Pulls). Cloudflare's shared certificate would prove only that a request came through Cloudflare, not through this zone.

- Only the CA certificate reaches AWS, never its private key.
- Origin pulls must be on in Cloudflare before this is deployed, and stay on, or every request fails. The client certificate must be renewed before it expires.
- The deploy script checks the CA file with `openssl` before restarting anything, because `caddy validate` accepts a CA file it can't read.

## 0039 HTTP/1.1 between Cloudflare and Caddy

Caddy offers only HTTP/1.1. Go's server rejects an undecodable path such as `/%` before Caddy sees it. Over HTTP/2 it resets the stream, which Cloudflare reports as a 520; over HTTP/1.1 it answers 400. Visitors still get HTTP/2 and HTTP/3 from Cloudflare, and WebSockets work.

## 0046 The host updates itself, and its image is pinned

Amazon Linux 2023 stays on the release its image came with until told otherwise, so a plain `dnf upgrade` finds nothing. Every Sunday at 09:00 UTC, a systemd timer on the host moves it to the latest release and installs all of its updates, as Amazon recommends, rather than only the security ones.

- It restarts the host only when an update needs it, such as a new kernel. The site is down for a minute or two then, at the quietest hour. A host that waits for someone to restart it would keep running the old kernel.
- `dnf-automatic` isn't used: it can't be given a release for its own runs only, and not every version of it can restart the host.
- The template takes the image as a fixed id. A parameter that always meant "the newest image" would replace the host during an unrelated stack update. `deploy-stack.sh` picks the newest one for a new stack and then keeps it; `AMI_ID` changes it.
