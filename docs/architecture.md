# Architecture

Status: the web app and deploy are live (v1.2.1). The voice sections describe the M2 and M3 plan.

## Zones

- **Internet:** visitors' browsers.
- **DMZ host (public subnet):** Caddy, Next.js web, SIP bridge, coturn. One Elastic IP. Today it runs Caddy and the web app only.
- **Private host (private subnet, no public IP):** Asterisk only (M3).

See the diagram in the [README](../README.md#architecture) and the decisions in [ADR 0002](adr/hosting.md#0002-two-ec2-hosts-with-docker-compose) and [ADR 0004](adr/voice-network.md#0004-asterisk-is-reached-only-through-the-dmz).

## Web app (M1)

Next.js App Router, TypeScript strict, built as a standalone container image. The contact form and the 404 page's broken-link report send mail through SES ([ADR 0018](adr/email.md#0018-sending-through-amazon-ses)). The `/tests` page starts visitor test runs on GitHub Actions ([ADR 0022](adr/testing-and-ci.md#0022-visitors-can-start-test-runs)).

## Browser SIP client (M2)

SIP over secure WebSocket, audio over WebRTC (DTLS-SRTP).

## SIP bridge and TURN (M2, M3)

Token-checked WebSocket bridge to Asterisk ([ADR 0029](adr/voice-network.md#0029-sip-bridge-and-one-time-call-tokens)), running in the local compose stack since M2b; coturn with `allowed-peer-ip` locked to Asterisk and credentials from the same token API, since M2c ([ADR 0031](adr/voice-network.md#0031-turn-relay-locked-to-asterisk)).

## Asterisk sample IVR (M2)

Asterisk 22 LTS with a PJSIP WebRTC endpoint ([ADR 0026](adr/ivr-and-phone.md#0026-asterisk-from-ubuntu-prompts-by-piper)). Menu: 1 plays a prompt, 2 reads back DTMF digits, 3 is an echo test, invalid input re-prompts, silence hangs up. Callers press a key or say the choice, which a Vosk container, reachable only from Asterisk, hears ([ADR 0035](adr/ivr-and-phone.md#0035-menu-choices-heard-by-vosk)). Prompts are text, spoken at call time by a Piper container that only Asterisk can reach. The IVR app (dialplan, prompts, TTS script) is in `apps/ivr/`; the containers that run it are in `deploy/ivr/`.

Every browser call is recorded, and the call mailer (`apps/call-mailer/`) emails the recording to the owner when the call ends, then deletes it. It shares a folder with Asterisk, not a network ([ADR 0037](adr/ivr-and-phone.md#0037-browser-calls-emailed-to-the-owner)).

## Deploy (M1)

GHCR images, GitHub OIDC, Systems Manager Run Command. See [ADR 0003](adr/hosting.md#0003-deploys-through-ghcr-oidc-and-systems-manager), [ADR 0015](adr/hosting.md#0015-the-host-runs-pinned-files) and [Deploys](aws-setup.md#deploys).
