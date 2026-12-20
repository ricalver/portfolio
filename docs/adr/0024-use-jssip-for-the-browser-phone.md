# 0024. Use JsSIP for the browser phone

- Status: accepted
- Date: 2026-12-20

## Context

The browser phone (M2) needs a SIP stack that runs SIP over a secure WebSocket and places WebRTC audio calls to Asterisk's PJSIP endpoint. The owner's rule is to prefer popular, maintained libraries over homemade code, and the site's UI is built from shadcn/ui and Tailwind CSS ([ADR 0021](0021-use-shadcn-ui-and-tailwind-for-components.md)).

Options checked on 2026-12-20:

| Option                     | Stars, activity                    | License      | Notes                                                        |
| -------------------------- | ---------------------------------- | ------------ | ------------------------------------------------------------ |
| JsSIP 3.15.1               | 2.6k, release on 2026-12-17        | MIT          | Headless, ships TypeScript types, works with Asterisk        |
| SIP.js 0.21.2              | 2.1k, no npm release since 2022-10 | MIT          | Headless TypeScript stack; releases have stalled             |
| react-sip-kit, react-sipjs | Under 30 stars                     | MIT, ISC     | Small React wrappers on SIP.js, pre-1.0 or abandoned         |
| react-softphone            | 39 stars                           | ISC          | Drop-in UI built on MUI and Emotion, which clash with ours   |
| Browser-Phone              | 676 stars, last push 2024-11       | AGPL-3.0     | Full jQuery app; AGPL does not mix with this MIT repo        |
| Twilio, Telnyx SDKs        | Popular                            | Paid service | Calls go to the vendor's cloud and skip Asterisk and the DMZ |

No ready-made dialer is both popular and compatible with shadcn/ui.

## Decision

- **JsSIP** is the SIP engine. It is used only behind an adapter in the phone package ([ADR 0025](0025-build-the-phone-as-a-reusable-package.md)), so the UI never imports it.
- The phone's UI is composed from shadcn/ui parts (Card, Button, Badge, Toggle, Tooltip) and lucide icons, not from a third-party dialer.

## Consequences

- One small runtime dependency for SIP, with regular releases and types.
- The call state machine and the adapter are our own code, kept small and unit tested.
- If JsSIP stalls, a SIP.js adapter can replace it without touching the UI.

## Alternatives considered

- SIP.js: equally capable, but no npm release in over four years.
- A drop-in React softphone: none is maintained, popular and shadcn-compatible.
- A hosted voice SDK: per-minute cost, and it removes the Asterisk and DMZ parts the portfolio exists to show.
