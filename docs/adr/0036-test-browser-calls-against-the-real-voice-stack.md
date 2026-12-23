# 0036. Test browser calls against the real voice stack

- Status: accepted
- Date: 2026-12-23

## Context

SIPp proves the IVR and the bridge work, and unit tests prove the phone's logic, but neither shows that a visitor's browser can hold a conversation with the IVR. That takes the site's call token, SIP over WebSocket, ICE through the TURN relay, and audio both ways. A call can look connected and still be silent.

## Decision

- **Playwright places real calls** from the phone widget to Asterisk, in Chromium and Firefox. Nothing in the call is a stand-in except what the microphone hears.
- **Each call is checked from both ends.** The browser runs an FFT on the audio it receives (Web Audio's `AnalyserNode`), and the IVR's log says what Asterisk did. A phrase spoken by the caller and recognized by the IVR proves audio got in; tones that come back from the echo test prove it got out.
- **The test plays the caller's audio through Web Audio**, in place of the browser's fake microphone, which can't play a file in Firefox or wait for a prompt in Chromium. The page still asks for the microphone.
- **The site is its production image**, built with the phone on. Static pages decide at build time whether to show the phone, so the image takes `VOICE_ENABLED` as a build argument. The secrets are not build arguments: the server reads them when it runs.
- **A config and a CI job of their own** (`playwright.call.config.ts`, `Browser calls`). They need the whole stack, and run one call at a time, because a browser can't tag its call for the log.

## Consequences

- The CI job builds the voice images again, beside the `IVR` job, and runs only when the phone or the voice stack changes, and in the full suite.
- Firefox runs Web Audio only with an output device, so CI starts PulseAudio with its virtual one.
- WebKit isn't covered: Playwright can't give it a microphone.
- An image built with `VOICE_ENABLED` but run without the secrets shows a phone whose calls fail as unavailable. Production keeps it off until M3.
