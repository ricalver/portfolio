---
name: web-design-guidelines
description: Full design review of this site's UI, and the design questions to settle before building or restyling a surface. Use for /design-review, or when the owner asks for a full review, an audit or a design interview. For everyday UI changes use ui-essentials.
---

# Web design guidelines

The deep end of this repo's design rules. It costs more to read than `ui-essentials`, so load only the file the task needs, and no other design skill.

| Task                                                | Read                                                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan a new surface, or question the owner about one | [references/design-brief.md](references/design-brief.md)                                                                                    |
| Full design review                                  | [Web Interface Guidelines](../../../docs/vendor/web-interface-guidelines.md), then [references/craft-review.md](references/craft-review.md) |
| Where a rule came from                              | [references/sources.md](references/sources.md)                                                                                              |

When rules disagree: the owner's request, then the "Repo-specific rules" in [AGENTS.md](../../../AGENTS.md), then `ui-essentials`, then these files, then Vercel's guidelines.

## Review steps

1. Take the files or pattern given. If none, use the default in `/design-review`.
2. Check the code against Vercel's guidelines, as vendored in `docs/vendor/`. Don't fetch rules from the network; `node scripts/sync-guidelines.mjs` refreshes that copy.
3. Look at the running page with the `playwright-cli` skill and check it against `craft-review.md`. Code alone doesn't show depth, spacing or motion, so a few screenshots are fine here.
4. Report findings as `path:line  rule  what to change`, worst first, grouped by file. Leave out what passes.

This skill belongs to the repo ([ADR 0035](../../../docs/adr/0035-own-the-design-review-skill.md)). Edit it by hand.
