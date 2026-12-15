# Threat model

Status: placeholder for M0. The full model is written in M3 and M4; the `security-reviewer` agent checks changes against it.

## Assets

- The owner's inbox (via the contact form) and SES sending reputation.
- The Asterisk host and the AWS account bill.
- The repo's supply chain and deploy role.

## Main threats and planned controls

| Threat                      | Control                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------- |
| Contact form spam           | Honeypot, minimum time-to-submit, per-IP rate limit, link filter; Turnstile if needed |
| SIP scanning and toll fraud | Asterisk has no public IP; bridge allows only the IVR extension; no PSTN trunk        |
| Open TURN relay             | coturn `allowed-peer-ip` locked to Asterisk; short-lived credentials                  |
| Call abuse and cost         | Short-lived tokens, per-IP rate limit, 3-minute cap, concurrency limit                |
| Leaked credentials          | OIDC deploys, no stored AWS keys, gitleaks in CI                                      |
| Vulnerable dependencies     | Dependabot, dependency review, Trivy, CodeQL                                          |
