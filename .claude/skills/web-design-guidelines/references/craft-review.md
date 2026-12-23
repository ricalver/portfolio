# Craft review

What to look for on the running page, after the code passes Vercel's guidelines. `ui-essentials` holds the rules; this file is how to judge the result. Check light, dark and one picked color pair, at 320px, a laptop width and ultra-wide.

## First look

- Squint, or view it at quarter size. The main action and the current state should still be findable. If everything has the same weight, nothing leads.
- Name what the surface is with its title covered. A phone should read as a phone.
- Count the visible choices at one decision point. Past four or so, group them or move some behind a menu.
- Remove each border, divider, label and icon in turn. Keep it only if something gets harder to understand.
- Look for the same thing said twice: a heading and a label, an icon and a badge, two links to one place.

## Depth and surface

- Open every menu, combobox, hover card and dialog. Each must be noticed as it opens, against the panel and against the page. Compare the computed backgrounds: the same value on two layers is a defect.
- One light source: highlights on top edges, shadows below, the same on every layer.
- Nested corners run parallel. Hairlines are a tint of the ink, not a flat gray.
- A dark panel on a light page needs its own text, border, focus and disabled colors. Check that it doesn't inherit the page's.

## Type, spacing and alignment

- Three or four text sizes in a compact tool, with clear steps. One family; the mono face only for addresses, digits and code.
- Related controls sit closer together than unrelated ones. Spacing comes from the scale, not from one-off values.
- Icons and text share an optical center. Rows share a baseline and one control height.
- Long names, long addresses, 200% zoom and a wider translation don't break it.

## States

Walk the whole path by mouse, then by keyboard, then by touch:

- Idle, loading, success, empty, error, offline, slow, permission denied, and leaving halfway.
- Every state says what is going on and what can be done next. A locked field says why.
- Fast repeated clicks, a change of mind mid-animation, and a second tab.
- Focus is always visible, never hidden behind a fixed element, and never lost when something closes.
- Live regions announce the change once, as a whole phrase. Timers, meters and rotating text stay quiet.

## Motion

- Record or step through each transition, open and close. No jump at the start or end, no blurred or stretched text at rest, no neighbors moved by a hover.
- Related changes move together and share one easing. Remove any motion that wouldn't be missed.
- Repeat with `prefers-reduced-motion`: less movement, same information.
- On the owner's laptop it stays smooth with a call running. Loops stop when hidden or off screen.

## Rank the findings

1. Blocks a task, loses input, or shuts someone out.
2. A missing or misleading state.
3. Hierarchy, depth or consistency.
4. Polish.

Fix in that order. If the idea itself is wrong, say so instead of polishing it.
