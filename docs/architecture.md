# Architecture

Status: the web app and deploy are live (v1.2.1). The voice sections describe the M2 and M3 plan.

## Zones

- **Internet:** visitors' browsers.
- **DMZ host (public subnet):** Caddy, Next.js web, SIP bridge, coturn. One Elastic IP. Today it runs Caddy and the web app only.
- **Private host (private subnet, no public IP):** Asterisk only (M3).

See the diagram in the [README](../README.md#architecture) and the decisions in [ADR 0002](adr/0002-host-on-two-ec2-instances-with-compose.md) and [ADR 0004](adr/0004-dmz-sip-bridge-and-coturn-locked-to-asterisk.md).

## Web app (M1)

Next.js App Router, TypeScript strict, built as a standalone container image. The contact form and the 404 page's broken-link report send mail through SES ([ADR 0018](adr/0018-send-contact-mail-through-ses.md)). The `/tests` page starts visitor test runs on GitHub Actions ([ADR 0022](adr/0022-let-visitors-start-test-runs-on-github-actions.md)).

## Browser SIP client (M2)

SIP over secure WebSocket, audio over WebRTC (DTLS-SRTP).

## SIP bridge and TURN (M2, M3)

Token-checked WebSocket bridge to Asterisk ([ADR 0029](adr/0029-admit-browser-calls-with-a-one-time-token-at-the-bridge.md)), running in the local compose stack since M2b; coturn with `allowed-peer-ip` locked to Asterisk and credentials from the same token API, since M2c ([ADR 0031](adr/0031-relay-browser-audio-through-coturn-locked-to-asterisk.md)).

## Asterisk sample IVR (M2)

Asterisk 22 LTS with a PJSIP WebRTC endpoint ([ADR 0026](adr/0026-run-asterisk-from-ubuntu-and-speak-prompts-with-piper.md)). Menu: 1 plays a prompt, 2 reads back DTMF digits, 3 is an echo test, invalid input re-prompts, silence hangs up. Callers press a key or say the choice, which a Vosk container, reachable only from Asterisk, hears ([ADR 0035](adr/0035-hear-menu-choices-with-vosk.md)). Prompts are text, spoken at call time by a Piper container that only Asterisk can reach. The IVR app (dialplan, prompts, TTS script) is in `apps/ivr/`; the containers that run it are in `deploy/ivr/`.

Every browser call is recorded, and the call mailer (`apps/ivr/call_apps/call_mailer/`) emails the recording to the owner when the call ends, then deletes it. It shares a folder with Asterisk, not a network ([ADR 0037](adr/0037-email-recordings-of-browser-calls-to-the-owner.md)).

## Deploy (M1)

GHCR images, GitHub OIDC, Systems Manager Run Command. See [ADR 0003](adr/0003-deploy-via-ghcr-oidc-and-ssm.md), [ADR 0015](adr/0015-deploy-the-dmz-host-from-pinned-files-over-ssm.md) and [Deploys](aws-setup.md#deploys).
