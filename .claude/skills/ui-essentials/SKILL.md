---
name: ui-essentials
description: Short UI checklist for everyday changes under apps/web/ (copy, layout, styling, forms, the call demo). Use this instead of the full web interface guidelines unless a full design review is asked for.
---

# UI essentials

A trimmed checklist drawn from Vercel's [Web Interface Guidelines](../../../docs/vendor/web-interface-guidelines.md) (MIT), limited to what this site uses. The repo rules in [AGENTS.md](../../../AGENTS.md) win where they differ.

Do not read the full guidelines for everyday work. They are for a full design review only: `/design-review`, or when the owner asks for one.

## Components

- Use shadcn/ui first: buttons, inputs, popovers, dialogs, menus, badges, checkboxes, and the rest. Add a missing one with the shadcn CLI rather than writing it; style it with Tailwind classes on the site tokens.
- Prefer a popular library to homemade code (icons from `lucide-react`, sharing from `react-share`), and suggest one when a task needs something new.

## Keyboard and focus

- Everything works from the keyboard. Use native `button`, `a`, `label` before ARIA.
- Visible `:focus-visible` rings; never `outline: none` without a replacement. Sticky header must not cover focus (`scroll-margin-top` on headings).
- Keep the "Skip to content" link and one `<h1>`, then ordered `<h2>`–`<h6>`.

## Targets and input

- Hit targets at least 24px (44px on mobile). Mobile input font-size at least 16px.
- Never disable zoom. Never block paste.

## Forms (contact form)

- Visible label, correct `type`, `name`, `autocomplete` and `inputmode` on every field. No spellcheck on email.
- Submit stays enabled until the request starts, then shows "Sending…" and keeps its label.
- Errors sit beside their field and are announced (`aria-live="polite"`). On submit, focus the first error.
- Trim values. Placeholders end with `…`.

## Navigation and state

- Navigation uses `<a>`/`<Link>`, never `<div onClick>`. Back/Forward restores scroll.

## Motion

- Honor `prefers-reduced-motion`. Animate only `transform` and `opacity`.
- Never `transition: all`; list the properties.

## Content

- Use `…`, curly quotes, `&nbsp;` in units and brand names. `translate="no"` on brand names and code.
- Long text wraps or truncates (`min-w-0` on flex children). Design empty and error states.
- Status is never color alone. Icon-only buttons have an `aria-label`; decorative images get `aria-hidden` or empty `alt`.
- `<title>` matches the page. Dates and numbers go through `Intl`.

## Layout and performance

- Check phone, laptop and ultra-wide. No stray horizontal scrollbars. Respect safe-area insets.
- Images have explicit dimensions; preload above the fold, lazy-load the rest.
- Inputs with `value` have `onChange` (or use `defaultValue`) to stay hydration-safe.

## Theme and color

- `color-scheme` set for light and dark; `theme-color` matches the background.
- Meet contrast in both themes and raise it on hover, active and focus.

## Before saying a UI change is done

- `pnpm check`, then the affected Playwright specs (axe gate: zero serious or critical issues).
- Refresh visual baselines only when the change is meant to look different.
