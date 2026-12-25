# SIP phone

The browser phone that calls the sample Asterisk IVR. It lives inside the web app, but is kept modular so it could become its own package later ([ADR 0025](../../../docs/adr/ivr-and-phone.md#0025-a-modular-phone-inside-the-web-app)).

## Layout

| Folder        | Holds                                                                                                                                      |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `core/`       | The call state machine (`callReducer`), the `SipAdapter` interface, `PhoneSession` and `PhoneError`                                        |
| `adapters/`   | `JsSipAdapter`, on JsSIP ([ADR 0024](../../../docs/adr/ivr-and-phone.md#0024-jssip-for-the-browser-phone)), loaded only when a call starts |
| `react/`      | `useWebPhone()`, the state machine wired to an adapter                                                                                     |
| `components/` | `PhoneWidget` (corner button, panel, dial pad, microphone notice), `AddressField`, `HintCard` and the words (`labels.ts`)                  |
| `testing/`    | `FakeAdapter`, for tests of anything built on the phone                                                                                    |

The widget has three views. Closed, it is a round button in the window's bottom-right corner, with a small hint card beside it whose message fades from one to the next. Open, it is a panel: the address to call (it suggests the demo apps, filters them as you type and takes any SIP address), the status, call and mute, volume, and a menu with About, Settings and Help. Calling rolls out the dial pad, with the keys sent so far above it, and locks the address. A call can go on with the panel minimized.

Each call waits for the microphone before anything else, so no call token is spent before the visitor allows it; after two seconds without it, a red badge at the panel's upper left explains why and, when pressed, how to allow it. Then each call gets a fresh session and a fresh adapter: the SIP bridge admits a call token once and carries one call per connection ([ADR 0029](../../../docs/adr/voice-network.md#0029-sip-bridge-and-one-time-call-tokens)). A blocked microphone and a missing one get different messages. The adapter uses relay-only ICE when the session says so ([ADR 0031](../../../docs/adr/voice-network.md#0031-turn-relay-locked-to-asterisk)), and ends a call whose audio path fails or hasn't connected 10 seconds after the answer, so nobody is left in a silent call.

## Rules

- Code here imports only from this folder, `@/components/ui/*` (shadcn/ui) and `@/lib/utils`. ESLint enforces it.
- The site passes everything site-specific in: `getSession(target)` (the WebSocket URL, with a token for the demo apps, the ICE servers and the address to call), the demo apps, the heading, the About and Help content, any changed words, and a footer. The site's own wrapper is `components/features/phone/SitePhone.tsx`: demo apps go through the bridge and the relay; any other address goes straight from the browser to `wss://<its host>`, without either.
- `core/` has no React, DOM UI or SIP library imports.

## Try it

```sh
pnpm ivr:up       # the SIP bridge, Asterisk, Piper and coturn, with test settings
pnpm dev:docker   # the site at http://localhost:3000, with the phone in the bottom-right corner
```

## Run its tests

```sh
pnpm --filter @portfolio/web exec vitest run sip-phone
```
