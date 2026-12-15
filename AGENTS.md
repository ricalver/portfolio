# AGENTS.md

Rules for any coding agent working on this repo's UI. Project-wide guidance lives in [CLAUDE.md](CLAUDE.md).

## Web interface guidelines

All UI work follows Vercel's [Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines) (MIT licensed). Read the vendored copy at [docs/vendor/web-interface-guidelines.md](docs/vendor/web-interface-guidelines.md) before changing UI. Refresh it with `node scripts/sync-guidelines.mjs`; never edit it by hand.

The `web-design-guidelines` skill in `.claude/skills/` (also Vercel's, MIT) reviews files against the same rules, and `/review-ui` runs it on changed files.

## Repo-specific rules

These add to the upstream guidelines and win where the two differ.

- **Forms:** every field has a visible label, the right `type` and `autocomplete`, and errors sit beside their field. The submit button is never disabled before the user tries to submit; on submit it shows "Sending…" and focus moves to the first error.
- **Contact details:** never render the owner's email address or phone number. Link GitHub and LinkedIn only.
- **Call demo:** connection and call state are announced to screen readers (`aria-live="polite"`). The dial pad works from the keyboard. Mute and hang up are real buttons with accessible names.
- **Accessibility gate:** every page must pass `@axe-core/playwright` with zero serious or critical violations.
- **Motion:** respect `prefers-reduced-motion`.
- **Colour:** support light and dark via `color-scheme`; never rely on colour alone to show state.
- **Links:** the repo link appears in the header and footer of every page.
