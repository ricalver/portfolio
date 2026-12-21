# 0030. Check DTMF at the packet level and recordings by their spectrum

- Status: accepted
- Date: 2026-12-21

## Context

The owner wants the IVR to join a call to a second app, and wants proof that key presses cross that bridge intact: every key, `A` to `D` included, held down for a long time, with the same number of RFC 4733 packets going into the bridge as coming out. The owner also wants the test-call recordings compared run over run, so a change in what a call sounds like fails a test.

## Decision

- **A second app on the private network.** The DTMF echo app (`apps/ivr/dtmf-echo.conf`) runs in its own container, `dtmf-echo`, from the same Asterisk image. The IVR's option 4 dials it over UDP as the `ivr-bridge` endpoint, which needs a password (`SIP_BRIDGE_PASSWORD`) on both sides. It is reachable only from the private network, like the IVR.
- **Packets pass straight through.** The bridge must be a native RTP bridge, so nothing in Asterisk may listen to the call: no Dial options that watch for keys, and the IVR stops its test recording (`StopMixMonitor`) before it dials. The echo app records its own side instead. Otherwise Asterisk decodes the keys and sends fresh packets, about 5 per press instead of 43.
- **The test sends the keys; tcpdump counts them.** SIPp places the call, but the test sends the RFC 4733 events from its own socket, built with Scapy, since SIPp can't send `A` to `D` or a long press and its capture playback needs root. A test-only container, `ivr-capture`, runs tcpdump in the Asterisk container's network namespace, as root with only `NET_RAW`, and keeps only telephone-event packets. The test compares the counts key by key.
- **Recordings compared by spectrum.** The FFT comparison uses SciPy (`scipy.signal.welch` over `scipy.fft`): each recording becomes its length, its loudness and its average spectrum over 300 to 3400 Hz, and the newest recording of each test must stay close to the earlier ones. The test reads the files and reports only pass or fail and the numbers; agents still never listen to or read the recordings themselves.

## Consequences

- A change that makes Asterisk touch the media in the bridge, such as recording it, fails the DTMF test with uneven counts. Recording browser calls later must not record the bridged leg on the IVR side.
- `ivr-capture` and the test passwords exist only in `compose.test.yaml`. Production has no capture and random passwords; with no `SIP_BRIDGE_PASSWORD`, option 4 tells the caller the app isn't available.
- The recording comparison needs earlier recordings, so it skips on a first run and in CI, and a deliberate prompt change needs that test's old recordings deleted.
