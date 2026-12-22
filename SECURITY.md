# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's **Report a vulnerability** button on the Security tab of this repository. Do not open a public issue. You should get a reply within a week.

## Scope

In scope: this repository's code and configuration, and the live site and voice demo it deploys.

Out of scope: denial-of-service testing, social engineering, and anything targeting third-party services (AWS, GitHub, Let's Encrypt).

## Testing this project yourself

The repo's security suite (`tests/security/`) runs only against the local production build or the project's own deployment. Please run it locally with `pnpm build && pnpm security` rather than against the live site. ZAP, SIP scans and malformed SIP messages join it in M3.

## Design notes

- Voice (from M3): Asterisk has no public IP. Only the SIP bridge and coturn on the DMZ host can reach it.
- Voice (from M3): browser calls need a short-lived credential from the site's API, and are rate-limited, time-capped and limited in concurrency.
- Deploys use GitHub OIDC and AWS Systems Manager. No SSH port is open and no long-lived AWS keys are stored in GitHub.

See [docs/threat-model.md](docs/threat-model.md) for more.
