# 0035. Hear menu choices with Vosk

- Status: accepted
- Date: 2026-12-22

## Context

Callers could only press keys, and keys can travel apart from the audio (SIP INFO). A menu choice made by voice proves that the caller's audio reached Asterisk, which is what the TURN relay (ADR 0031) is for. Asterisk has no speech recognition of its own. It has to run locally, on arm64, in little memory.

## Decision

- **Vosk with its small English model** runs in its own container, `deploy/ivr/vosk`. It is Vosk's own WebSocket server script, pinned by commit and checksum, and the model is downloaded and checked against its checksum when the image is built. Nothing leaves the network at run time, and another engine can take its place behind `listen.py`.
- **Only Asterisk can reach Vosk and Piper.** The three share a `speech` network that nothing else joins, so the bridge and coturn, which the internet reaches, have no route to them. The test container joins it in the test stack only. Where M3 puts them on a host, they stay on such a network with no published ports.
- **No training.** The small model takes a list of phrases when recognition starts and hears nothing else. The list is JSON, such as `["one", "sample prompt", "[unk]"]`, where `[unk]` stands for any other sound. The phrases are in `apps/ivr/prompts.ini`: `[speech:menu]` has each key with the phrases that stand for it, and `[speech]` has the ones that choose nothing, such as "um", "what" and "hold on". Vosk picks the closest phrase it has, so without "um" in the list it hears "one".
- **`apps/ivr/ivr_agi/listen.py`** runs through EAGI, which gives a script the caller's audio. It plays the menu, streams the audio to Vosk with the `websockets` library, and sets the key the caller pressed or said. The audio is 16 kHz, the model's own rate.
- **Callers can talk over the menu.** A key or a spoken choice works at any time and stops the prompt. If both come together, the key wins. Speech that matches no phrase is ignored, and the menu goes on until 8 seconds after its end.
- **The menu's own echo doesn't count.** A caller's loudspeaker can send the prompt back, and Vosk understands even a faint echo: its last words, "echo app", chose 4. So when the menu starts, `ivr_agi/prompt_echo.py` has Vosk time the words of the prompt itself, in about 0.3 seconds, and note what it takes them for: the prompt's "to" sounds like "two". Words that the prompt said within the last 0.7 seconds are dropped from what the caller said. While the prompt plays, sounds quieter than a voice (`quiet` in `prompts.ini`) are silenced, since even the faint echo that a browser lets through hides the caller's words.
- A choice said several times counts once, because callers repeat it over the menu.
- Vosk must be at least 80% sure of a phrase (`confidence` in `prompts.ini`). The container's log has all that Vosk hears, how sure it is and why it wasn't taken, to adjust these limits for real voices.
- When Vosk can't be reached, the reason is logged and keys still work.

## Consequences

- Vosk takes about 155 MB of memory, and 175 MB with three callers speaking at once, the bridge's limit. Beside Piper (about 350 MB) and Asterisk (about 75 MB) that is some 600 MB, too tight for a 1 GB host once the system is counted, so M3 should plan for 2 GB.
- `test_speech.py` says every phrase to Vosk with Piper's voice, talks over the menu in a real call, and in another sends the menu back as a loudspeaker would. The browser call test (M2f) can say a phrase through coturn and look for it in the IVR's log.
- The tests' caller speaks the same way every time. With Piper's usual random variation, Vosk missed 5 of 200 "one"s and took 2 of 200 unrelated sentences for a choice, so those tests failed now and then.
- A synthetic voice is an easy speaker. Real voices, accents and noise will do worse, and a word that sounds like a phrase can pass for it: "tooth" is heard as "two". More phrases that choose nothing, such as "five" and "okay", and the confidence limit cut such mistakes from 48 to 24 of 165 tries with varied synthetic voices, and 69 of 70 real phrases were still heard.
- A caller who says a choice just as the menu says it (up to 0.7 seconds after) isn't heard and has to repeat it. On a loudspeaker with no echo cancellation, speech over the menu mixes with its echo and isn't heard until the menu ends. Browsers cancel echo by default.
- Vosk's server script needs `websockets` 13, an old release. Only Asterisk can reach it.
- Vosk's last release is from 2022. If it stops working, `listen.py` is the only code that knows it.

## Alternatives considered

- Vosk's ready-made image: amd64 only, and its 1.8 GB model can't take a phrase list.
- Vosk's Asterisk module (`res_speech_vosk`): it ignores phrase lists, and would have to be compiled for each Asterisk version.
