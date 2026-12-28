# IVR and browser phone

## 0024 JsSIP for the browser phone

JsSIP is the SIP engine: popular, maintained and typed. Only an adapter uses it, so another stack could replace it without touching the UI. No ready-made dialer was both popular and compatible with shadcn/ui, so the phone's UI is composed from shadcn/ui parts.

## 0025 A modular phone inside the web app

The phone could become a standalone library later, but isn't a package now. It is one folder with a framework-free core (a typed call state machine and an adapter interface), the JsSIP adapter, a React hook and the components.

- It imports only itself, `@/components/ui/*`, `@/components/audio-ui/*` and `@/lib/utils`, which ESLint enforces.
- Everything site-specific comes in as config: the WebSocket URL, ICE servers, a credentials callback, the number and the labels.
- A fake adapter makes it testable without Asterisk.

## 0026 Asterisk from Ubuntu, prompts by Piper

**Asterisk 22 LTS comes from Ubuntu 26.04 packages**, which bring security fixes for arm64 and amd64 until 2028 without a source build. Versions aren't pinned, so a rebuild picks up fixes. The image loads only the modules the IVR needs and runs unprivileged with every capability dropped. Passwords come from the environment.

**Prompts are text, spoken at call time** by Piper in its own container, so they can be edited without recording. Audio is cached under a hash of the voice and text. When Piper is down the caller hears a beep and the call goes on. The voice is downloaded when the image is built, so nothing needs the internet at run time.

Piper and Asterisk are GPL programs that run unchanged as separate services, so the repo's own code stays MIT.

## 0028 Test-call recordings

A call with a valid `X-Test-Id` is recorded when `IVR_RECORDINGS` names a folder, which only the test stack does, so the owner can hear a call that failed. The newest few per test are kept, git-ignored, and CI doesn't upload them.

- A test id may hold only letters, digits, `_` and `-`, so a caller can't choose the file path.
- Agents never listen to or parse recordings. They check calls through the IVR log.
- On Linux the recordings folder needs `chmod 0777`, because Asterisk's uid differs from the user's.

## 0035 Menu choices heard by Vosk

A spoken menu choice proves that the caller's audio reached Asterisk, which key presses don't, since they can travel apart from it. **Vosk with its small English model** runs locally in its own container, with the server script and model checked against pinned checksums.

- **Only Asterisk can reach Vosk and Piper**, on a network that nothing facing the internet joins.
- **It hears only a list of phrases**, so there is no training. The list, in the prompts config, needs words that choose nothing, such as "um": Vosk picks the closest phrase it has, and without "um" it hears "one".
- **Callers can talk over the menu.** If a key and a spoken choice come together, the key wins. When Vosk is down, keys still work.
- **The menu's own echo doesn't count.** A loudspeaker can send the prompt back, and Vosk understands even a faint echo. So Vosk first times the words of the prompt itself, and words that the prompt said within the last 0.7 seconds are dropped. A caller who speaks a choice just as the menu does has to repeat it.
- Vosk must be 80% sure. Its log shows what it heard and why it wasn't taken, to tune the limits for real voices, which do worse than the synthetic ones in the tests.
- **Memory:** Vosk, Piper and Asterisk need about 600 MB together, so M3 should plan for a 2 GB host.
- Vosk's last release is from 2022, and its server needs the old `websockets` 13. One script knows about Vosk, so another engine could take its place.

## 0037 Browser calls emailed to the owner

Every browser call is recorded and emailed to the owner as a WAV, whatever headers it carries. The privacy and terms pages say that calls may be recorded.

- **Stereo, the caller left and the IVR right:** MixMonitor writes each side to its own WAV (its `r` and `t` options), and `sox -M` joins them when the call ends. MixMonitor's `D` option interleaves the sides itself, but only into headerless `.raw`, and Asterisk 22.8 garbles it when the sides differ in sample rate.
- **A separate mailer container** shares a folder with Asterisk but no network, so a mail problem can't affect a call and Asterisk holds no mail settings. Asterisk writes a hidden file and renames it at the end, so the mailer never sees half a recording.
- **Plain SMTP, set by environment variables:** Mailpit locally and in CI, and SES's SMTP address later. It signs in only over TLS.
- **Retention:** a recording is deleted once the mail server accepts it. One that can't be sent is retried every minute and deleted after 7 days. A crash between sending and deleting sends it twice.
- **At most 50 emails per UTC day.** Past that, recordings are deleted unsent and logged. The count restarts with the container.
- **For M3:** Asterisk's host has no route to the internet, so it needs a way to reach SES, and a choice between an SMTP credential and the instance role.
