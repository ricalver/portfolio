# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's **Report a vulnerability** button on the Security tab of this repository. Do not open a public issue. You should get a reply within a week.

## Scope

In scope: this repository's code and configuration, and the live site and voice demo it deploys.

Out of scope: denial-of-service testing, social engineering, and anything targeting third-party services (AWS, GitHub, Let's Encrypt).

## Testing this project yourself

The repo's own security tests (ZAP baseline, SIP scans, malformed SIP messages) run only against the local compose stack or the project's own AWS account. Please run them locally with `docker compose` rather than against the live site.

## Design notes

- Asterisk has no public IP. Only the SIP bridge and coturn on the DMZ host can reach it.
- Browser calls need a short-lived credential from the site's API, and are rate-limited, time-capped and limited in concurrency.
- Deploys use GitHub OIDC and AWS Systems Manager. No SSH port is open and no long-lived AWS keys are stored in GitHub.

See [docs/threat-model.md](docs/threat-model.md) for more.
