# 0026. Run Asterisk from Ubuntu packages and speak prompts with Piper

- Status: accepted
- Date: 2026-12-20

## Context

The sample IVR (M2) needs an Asterisk image for arm64 (the AWS hosts) and amd64 (laptops and CI), kept up to date with security fixes. Its prompts must be editable later without re-recording, so they can't be audio files in the repo.

## Decision

- **Asterisk 22 LTS from Ubuntu 26.04 LTS packages** (`deploy/ivr/asterisk/Dockerfile`). Asterisk 22 gets security fixes until October 2028, and Ubuntu publishes them as package updates for both architectures. Package versions aren't pinned, so a rebuild picks up fixes.
- The image keeps only the package's `asterisk.conf` and `indications.conf`. Every other config comes from the repo: service configs from `deploy/ivr/asterisk/config/`, and the IVR app (dialplan, prompts, TTS script) from `apps/ivr/`. `modules.conf` loads only the modules the IVR needs (no AMI, ARI, IAX2 or sample dialplans).
- Asterisk runs as the unprivileged `asterisk` user with every Linux capability dropped. Passwords come from the environment when the container starts and are never committed. SIP is allowed only from the container's own network, which the entry point reads from its interface, so no address is fixed.
- **Prompts are text** in `apps/ivr/prompts.ini`, spoken at call time by **Piper** (`piper-tts`, its HTTP server) in its own container on the private network. The dialplan calls `apps/ivr/agi/tts.py`, which sends the text to Piper, converts the audio for Asterisk with sox and caches it under a hash of the voice and text. An edited prompt is spoken fresh on the next call. When Piper is down, the IVR plays a beep instead of dropping the call.
- The Piper voice is downloaded when its image is built, so neither container needs the internet at run time.

## Consequences

- No source build of Asterisk: images build in a few minutes on both architectures.
- Piper adds memory on the private host, which may need a `t4g.small` instead of a `t4g.micro` in M3.
- Piper and Asterisk are GPL programs that run as separate services, unchanged; the repo's own code stays MIT.
- Moving to Asterisk 24 LTS later means a newer Ubuntu release or a source build; the configs carry over.
