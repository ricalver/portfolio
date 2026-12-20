# 0025. Keep the SIP phone modular inside the web app

- Status: accepted
- Date: 2026-12-20

## Context

The owner wants the browser phone designed so it _could_ become a standalone library later, but not made into a package now. Code inside a web app tends to pick up site imports, copy and styles, which would make a later split hard.

## Decision

- The phone lives in `apps/web/sip-phone/`, as its own module inside the web app:
  - `core/`: the typed call state machine, events and a `SipAdapter` interface. No React and no UI.
  - `adapters/`: the JsSIP adapter ([ADR 0024](0024-use-jssip-for-the-browser-phone.md)).
  - `react/`: a provider and a `useWebPhone()` hook over the core.
  - `components/`: a `PhoneCard` made of smaller parts (`DialPad`, `CallStatus`, `CallControls`, `CallTimer`), built from shadcn/ui.
- Code in `sip-phone/` imports only from itself, `@/components/ui/*` and `@/lib/utils`. ESLint enforces this.
- Everything site-specific comes in as config: the WebSocket URL, ICE servers, a credentials callback, the number to dial and the labels.
- Styling uses shadcn theme tokens (`primary`, `muted`, `border`), so the card would fit any shadcn site.

## Consequences

- Splitting it out later means moving one folder and adding a `package.json`; the shadcn/ui imports already match the paths a shadcn registry item uses.
- A fake adapter makes the state machine and the UI testable without Asterisk.
- The state machine is a typed reducer, not XState, so a future package would carry no extra dependency.

## Alternatives considered

- A workspace package now: a cleaner boundary, but more setup than M2 needs.
