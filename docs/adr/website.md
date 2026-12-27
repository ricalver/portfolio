# Website

Visitors' browsers talk only to this site until they choose otherwise, apart from the Cloudflare analytics script on the live pages. ADRs 0009, 0010 and 0012 follow from that.

## 0009 Profile photo from GitHub

The home page shows the owner's GitHub avatar through the site's image service, which caches it for up to an hour. LinkedIn's photo URLs expire and its terms forbid scraping. GitHub never sees visitors' addresses.

- Only that one avatar path, two widths and one quality are allowed, so nobody can make the small host resize images on demand.
- Tests answer with a local placeholder.

## 0010 Color pickers and share links

The owner chose **vanilla-colorful** for the page and box color pickers, and **react-share** for the share buttons.

- A picked color is accepted only as six-digit hex, since it is written into the page's styles. Text colors are recomputed to keep WCAG 4.5:1.
- Share buttons open the network's page when pressed. No network script or pixel loads with the page.

## 0012 CI badge served by the site

`/badges/ci.svg` fetches GitHub's badge on the server and caches it for five minutes. Anything but a small SVG is replaced with a local "CI unknown" badge. It is shown with `<img>`, where SVG scripts never run. Tests stub it, so visual baselines don't depend on CI results.

## 0021 shadcn/ui and Tailwind CSS

UI parts come from **shadcn/ui** (Radix primitives, `cmdk`, lucide icons) rather than hand-written controls, which each need their own focus, keyboard and ARIA work. Components are copied into the repo as vendored code: re-add them or make small, commented edits.

- Tailwind v4's preflight reset is left out, and the site's own styles sit in the `base` layer, so pages keep their look and utilities win.
- The site's color tokens stay the source of truth. shadcn's names map onto them, so components follow the palettes and the color pickers.
- Other shadcn registries fill gaps shadcn/ui has: audio-ui's waveform editor for call recordings, and React Bits' PillNav. audio-ui's copy stays as its registry ships it, so an update is a clean re-add: Prettier, TSDoc and TypeDoc skip it, and the few files this repo's stricter TypeScript settings reject start with `@ts-nocheck`, which ESLint allows only there.

## 0033 Security headers

`next.config.ts` sets every security header as a fixed string, so pages stay static and tests can check them without Caddy. Errors from Caddy or Cloudflare don't carry them.

- **The Content-Security-Policy is Report-Only.** To enforce it, rename the header after a release has run live with no violations in the console. There is no report endpoint; every Playwright browser test fails on a violation instead. Safari logs a harmless error about the missing report address, which tests ignore.
- **Inline scripts stay allowed**, because Next.js uses them and a nonce would make every page render per request.
- **No `eval`.** Zod's `eval` probe is turned off in the site's own zod module, and ESLint requires importing zod from there.
- **For the phone:** only this site may use the microphone. `connect-src` allows the bridge's origin, read from `VOICE_BRIDGE_URL` at build time, and any `wss:` address, because the owner chose to let visitors call any SIP address they type. Those calls go straight to that address's server, never through our bridge, Asterisk or relay.
