# 0024. Use JsSIP for the browser phone

- Status: accepted
- Date: 2026-12-20

## Context

The browser phone (M2) needs a SIP stack that runs SIP over a secure WebSocket and places WebRTC audio calls to Asterisk's PJSIP endpoint. The owner's rule is to prefer popular, maintained libraries over homemade code, and the site's UI is built from shadcn/ui and Tailwind CSS ([ADR 0021](0021-use-shadcn-ui-and-tailwind-for-components.md)).

No ready-made dialer that was checked is both popular and compatible with shadcn/ui.

## Decision

- **JsSIP** is the SIP engine. It is used only behind an adapter in the phone module ([ADR 0025](0025-keep-the-sip-phone-modular-in-the-web-app.md)), so the UI never imports it.
- The phone's UI is composed from shadcn/ui parts (Card, Button, Badge, Toggle, Tooltip) and lucide icons, not from a third-party dialer.

## Consequences

- One small runtime dependency for SIP, with regular releases and types.
- The call state machine and the adapter are our own code, kept small and unit tested.
- If JsSIP stalls, a SIP.js adapter can replace it without touching the UI.
