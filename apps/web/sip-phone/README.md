# SIP phone

The browser phone that calls the sample Asterisk IVR. It lives inside the web app, but is kept modular so it could become its own package later ([ADR 0025](../../../docs/adr/0025-keep-the-sip-phone-modular-in-the-web-app.md)).

## Layout

| Folder        | Holds                                                                                     | Status  |
| ------------- | ----------------------------------------------------------------------------------------- | ------- |
| `core/`       | Call state machine (`callReducer`) and the `SipAdapter` interface                         | Started |
| `adapters/`   | The JsSIP adapter ([ADR 0024](../../../docs/adr/0024-use-jssip-for-the-browser-phone.md)) | Planned |
| `react/`      | Provider and `useWebPhone()` hook over the core                                           | Planned |
| `components/` | `PhoneCard` and its parts (`DialPad`, `CallStatus`, controls)                             | Planned |

## Rules

- Code here imports only from this folder, `@/components/ui/*` (shadcn/ui) and `@/lib/utils`. ESLint enforces it.
- The site passes everything site-specific in as config: the WebSocket URL, ICE servers, a credentials callback, the number to dial and the labels.
- `core/` has no React, DOM UI or SIP library imports.

## Run its tests

```sh
pnpm --filter @portfolio/web exec vitest run sip-phone
```
