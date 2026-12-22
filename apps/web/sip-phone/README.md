# SIP phone

The browser phone that calls the sample Asterisk IVR. It lives inside the web app, but is kept modular so it could become its own package later ([ADR 0025](../../../docs/adr/0025-keep-the-sip-phone-modular-in-the-web-app.md)).

## Layout

| Folder        | Holds                                                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `core/`       | The call state machine (`callReducer`), the `SipAdapter` interface, `PhoneSession` and `PhoneError`                              |
| `adapters/`   | `JsSipAdapter`, on JsSIP ([ADR 0024](../../../docs/adr/0024-use-jssip-for-the-browser-phone.md)), loaded only when a call starts |
| `react/`      | `useWebPhone()`, the state machine wired to an adapter                                                                           |
| `components/` | `PhoneCard` (status, timer, dial pad, call, mute, hang-up) and its words (`labels.ts`)                                           |
| `testing/`    | `FakeAdapter`, for tests of anything built on the phone                                                                          |

Each call gets a fresh session and a fresh adapter: the SIP bridge admits a call token once and carries one call per connection ([ADR 0029](../../../docs/adr/0029-admit-browser-calls-with-a-one-time-token-at-the-bridge.md)). The adapter asks for the microphone itself, so a blocked microphone and a missing one get different messages, and it uses relay-only ICE when the session says so ([ADR 0031](../../../docs/adr/0031-relay-browser-audio-through-coturn-locked-to-asterisk.md)).

## Rules

- Code here imports only from this folder, `@/components/ui/*` (shadcn/ui) and `@/lib/utils`. ESLint enforces it.
- The site passes everything site-specific in: `getSession` (the WebSocket URL with its token, the ICE servers and the number to call), the heading, any changed words, and a footer. The site's own wrapper is `components/CallDemo.tsx`.
- `core/` has no React, DOM UI or SIP library imports.

## Try it

```sh
pnpm ivr:up       # the SIP bridge, Asterisk, Piper and coturn, with test settings
pnpm dev:docker   # the site, with the phone on, at http://localhost:3000/call
```

## Run its tests

```sh
pnpm --filter @portfolio/web exec vitest run sip-phone
```
