---
description: Scaffold a Playwright spec for a page or flow in the house style
argument-hint: '<page or flow, e.g. "contact form" or "/experience">'
---

Create a Playwright spec for: $ARGUMENTS

Follow `.claude/skills/playwright-tests/SKILL.md`. In short:

1. Put the spec in `tests/e2e/<area>/<name>.spec.ts`. Reuse fixtures and page objects from `tests/e2e/fixtures/` before writing new ones.
2. Use role-based locators (`getByRole`, `getByLabel`). No CSS or XPath selectors unless there is no accessible alternative, and say why in a comment.
3. No `waitForTimeout`. Wait on visible state with web-first assertions.
4. Tag the `describe` block (`@smoke` for critical paths, `@sip` for call tests, `@a11y` for axe checks).
5. Cover the happy path and at least one error path. Add an axe check for any new page.
6. Run the new spec once and report the result. If it fails, show the failure; do not weaken the assertion.
