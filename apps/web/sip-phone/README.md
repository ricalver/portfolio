# @portfolio/web-phone

A browser SIP phone, built so it can become a standalone library ([ADR 0025](../../docs/adr/0025-build-the-phone-as-a-reusable-package.md)). The site uses it to call the sample Asterisk IVR.

## Layers

| Layer | Entry point                  | Status                                                          |
| ----- | ---------------------------- | --------------------------------------------------------------- |
| Core  | `@portfolio/web-phone`       | Call state machine and the `SipAdapter` interface               |
| React | `@portfolio/web-phone/react` | Planned: provider and `useWebPhone()` hook                      |
| UI    | shadcn registry item         | Planned: `PhoneCard` with `DialPad`, `CallStatus`, and controls |

The JsSIP adapter ([ADR 0024](../../docs/adr/0024-use-jssip-for-the-browser-phone.md)) comes with the React layer.

## Rules

- Nothing here imports from `apps/web`. The host app passes everything site-specific as config.
- The core has no React, DOM UI or SIP library imports.

## Use the state machine

```ts
import { callReducer, initialCallState } from '@portfolio/web-phone';

let state = initialCallState;
state = callReducer(state, { type: 'connect' }); // { status: 'connecting' }
```

## Run its tests

```sh
pnpm --filter @portfolio/web-phone test
pnpm --filter @portfolio/web-phone typecheck
```
