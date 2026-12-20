# 0025. Build the phone as a reusable package

- Status: accepted
- Date: 2026-12-20

## Context

The owner wants the phone card designed so it could later become a standalone library for others. Code inside `apps/web` tends to pick up site imports, copy and styles, which would make that split hard later.

## Decision

- The phone lives in its own workspace package, `packages/web-phone` (`@portfolio/web-phone`). `pnpm-workspace.yaml` adds `packages/*`.
- Three layers, each with its own entry point:
  - **Core** (`@portfolio/web-phone`): the typed call state machine, events and a `SipAdapter` interface. The JsSIP adapter ([ADR 0024](0024-use-jssip-for-the-browser-phone.md)) implements it. No React and no UI.
  - **React** (`@portfolio/web-phone/react`): a provider and a `useWebPhone()` hook over the core.
  - **UI**: a `PhoneCard` made of smaller parts (`DialPad`, `CallStatus`, `CallControls`, `CallTimer`), built from shadcn/ui and shared later as a shadcn registry item.
- The package never imports from `apps/web`. Everything site-specific comes in as config: the WebSocket URL, ICE servers, a credentials callback, the number to dial and the labels.
- Styling uses shadcn theme tokens (`primary`, `muted`, `border`), so the card fits any shadcn site.
- It has its own tests, TSDoc, README and changelog, under the repo's MIT license. Publishing to npm is a later decision.

## Consequences

- The package boundary is enforced by lint (`no-restricted-imports` on `packages/**`) and by building and testing the package on its own.
- A fake adapter makes the state machine and the UI testable without Asterisk.
- One more workspace to keep in CI's path filters and in TypeDoc.

## Alternatives considered

- Components in `apps/web/components/`: quickest now, but the split later would mean untangling site imports.
- XState for the state machine: popular, but a dependency every user of the package would carry for about ten states and transitions. A typed reducer is small and fully unit tested; revisit if the machine grows.
- A separate repository: cleanest boundary, but splits the portfolio's history and CI for no gain yet.
