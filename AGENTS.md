# AGENTS.md

Rules for any coding agent working on this repo's UI. Project-wide guidance lives in [CLAUDE.md](CLAUDE.md).

## Web interface guidelines

All UI work follows Vercel's [Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines) (MIT licensed).

- **Everyday UI changes:** use the short `ui-essentials` skill in `.claude/skills/`. `/review-ui` checks changed files against it and the rules below.
- **Full design review (occasional):** `/design-review` checks the whole site against the full vendored copy at [docs/vendor/web-interface-guidelines.md](docs/vendor/web-interface-guidelines.md) with the `web-design-guidelines` skill. Only read the full copy for that, or when the owner asks.
- **New or restyled surfaces:** settle the design brief in that skill with the owner before building.

Refresh the vendored copy with `node scripts/sync-guidelines.mjs`; never edit it by hand.

## Repo-specific rules

These add to the upstream guidelines and win where the two differ.

- **Forms:** every field has a visible label, the right `type` and `autocomplete`, and errors sit beside their field. The submit button is never disabled before the user tries to submit; on submit it shows "Sending…" and focus moves to the first error.
- **Contact details:** never render the owner's email address or phone number. Link GitHub and LinkedIn only.
- **Call demo:** connection and call state are announced to screen readers (`aria-live="polite"`). The dial pad works from the keyboard. Mute and hang up are real buttons with accessible names.
- **Accessibility gate:** every page must pass `@axe-core/playwright` with zero serious or critical violations.
- **Motion:** respect `prefers-reduced-motion`.
- **Color:** support light and dark via `color-scheme`; never rely on color alone to show state.
- **Links:** the repo link appears in the footer of every page, and not in the header.
