# 0030. Test DTMF through the IVR's bridge, and compare recordings with references

- Status: accepted
- Date: 2026-12-21

## Context

The owner wants the IVR to join a call to a second app and to show that key presses cross that bridge: every key, `A` to `D` included, held down for a long time, counted with tcpdump on the way in and on the way out. The IVR must stay in the call, so Asterisk has to relay each key itself, and the call recording must go on through the bridge. The owner also wants each test call's recording checked against a verified reference recording.

## Decision

- **A second app on the private network.** The DTMF echo app (`apps/ivr/dtmf-echo.conf`) runs in its own container, `dtmf-echo`, from the same Asterisk image. The IVR's option 4 dials it over UDP as the `ivr-bridge` endpoint, which needs `SIP_BRIDGE_PASSWORD` on both sides. Only the private network reaches it, as with the IVR.
- **The IVR stays in the mix.** It keeps recording through the bridge and listens for 0 (`end-echo-leg` in `features.conf`), which hangs up the app's leg and brings the caller back to the menu. The app says 1 to 9, `*`, `#` and `A` to `D`; 0 never reaches it.
- **The test sends the keys; tcpdump counts them.** SIPp places the call, and the test sends G.711 audio and RFC 4733 events from its own socket, built with Scapy, as a phone would: SIPp can't send `A` to `D` or a long press, and its capture playback needs root. A test-only container, `ivr-capture`, runs tcpdump in the Asterisk container's network namespace, as root with only `NET_RAW`, and keeps telephone-event packets. The tests only read the capture; they never work out how many packets there should be.
- **What the counts show.** Asterisk relays each key as a new event of its own: the same key, in the same order, held for the same time, but in 5 packets where 43 came in. So the tests check keys, order and held time exactly, check that no other event code crosses the bridge, and check that each press's packets out are between 5% and 100% of its packets in.
- **The recording.** Asterisk sends no audio while a key is down, so the recording lacks those seconds. The test checks that its length is the call's time minus the time keys were held, within 3 seconds, and that it holds no silence over 6 seconds.
- **Reference recordings.** Each test has a reference, `<test>--reference.wav`, committed in `tests/sip/recordings/` and never rotated away. `pnpm ivr:references` makes each test's newest recording its reference, after the owner has listened to it. `test_recordings.py` compares each test's newest recording with its reference using SciPy (`scipy.signal.welch`): length within 3 seconds, loudness within 6 dB, and the spectra's correlation between 0.7 and 1.0. A recording with no audio fails the test rather than counting as a match. Agents never listen to or read the recordings themselves.

## Consequences

- The packet ranges are wide on purpose: the tests show the behavior rather than hunt for bugs. They can be tightened once there are runs to compare.
- `ivr-capture` and the test passwords exist only in `compose.test.yaml`. Production has no capture and random passwords; with no `SIP_BRIDGE_PASSWORD`, option 4 tells the caller the app isn't available.
- A deliberate change to a prompt or a call's script needs new references (`pnpm ivr:references`), reviewed by the owner.
