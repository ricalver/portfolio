# 0010. Colour pickers with vanilla-colorful and share links with react-share

- Status: proposed
- Date: 2026-12-16

## Context

The owner asked for two colour pickers in the header (page background and company boxes) using vanilla-colorful, and a share button on the profile photo using react-share.

## Decision

- **vanilla-colorful** (web components, no dependencies, about 3 KB) renders the picker and hex field. It is imported in the browser after hydration because custom elements need `window`. A chosen colour sets a CSS variable on `<html>` and is saved in localStorage; values are accepted only as six-digit hex, so nothing else can be written into the page's styles. Text colours are then recomputed in `lib/contrast.ts` so every text token meets WCAG 4.5:1 on the picked colours; the light and dark palettes there are checked against `globals.css` by a unit test.
- **react-share** renders the share buttons. They are plain buttons that open the network's share page in a popup when pressed. No network script, pixel or count request loads with the page. The shared address is always `https://rcalvert.dev/`.

## Consequences

- The site still loads nothing from third parties until a visitor presses a share button.
- Tests stub the LinkedIn share page and assert on the requested URL, so no test reaches a real network.
- Two runtime dependencies to keep updated (Dependabot covers them).

## Alternatives considered

- react-colorful: the React version of the same picker; the owner named vanilla-colorful.
- Hand-written share links: fewer dependencies, but the owner named react-share, which also keeps the per-network URL formats up to date.
