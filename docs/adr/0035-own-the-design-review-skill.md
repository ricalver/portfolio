# 0035. Own the design review skill

- Status: proposed
- Date: 2026-12-22

## Context

`web-design-guidelines` was a locked copy of Vercel's skill, recorded by hash in `skills-lock.json`. The owner wants the useful parts of three more design skills (Taste Skill, Impeccable, UI/UX Pro Max) in the repo's own skills, so that agents don't load and reconcile several large ones. Editing the locked copy would break its hash, and a later `skills update` would overwrite the edits.

The skill's `references/command.md` was also a second copy of rules that `docs/vendor/web-interface-guidelines.md` already holds in full.

## Decision

The repo owns `web-design-guidelines`. Its entry leaves `skills-lock.json`, which now locks only the `shadcn` skill. Vercel's text stays untouched in `docs/vendor/`, refreshed by `scripts/sync-guidelines.mjs`, and the skill points there.

`ui-essentials` stays the only skill for everyday work. `web-design-guidelines` holds a design brief and a craft review, each in its own file, read only when needed. Ideas from the other skills are rewritten in our own words, with credit in `references/sources.md`.

The official `shadcn` skill and MCP server are added for this project only. The skill is a locked copy of upstream, used for shadcn components and not for design rules. The MCP server is pinned in `.mcp.json` and runs against `apps/web`, where `components.json` lives. It starts through `pnpm --filter @portfolio/web exec`, because `pnpm --dir apps/web dlx` runs from the repo root when the installed pnpm is version 10 or older, and the server then finds no registries. `components.json` also names `@avara-ui` (MIT) as a registry for animated components.

## Consequences

- The `shadcn` skill runs `npx shadcn@latest info` when it loads, so it is not pinned. Skill scanners flag this. The package is the official one, and pinning it would mean editing the locked copy.

- One short skill for daily work, and no design plugins needed.
- Prettier and markdownlint now check `web-design-guidelines`.
- Improvements in the three source skills no longer arrive by themselves.
- `ui-essentials` grew. New rules should replace old ones where they can.

## Alternatives considered

- Keep the locked copy and add a third skill beside it: one more skill to choose from, which is the problem being solved.
- Edit the locked copy and update its hash by hand: the lock would then vouch for text that isn't upstream's.
- Keep the plugins installed and call them when needed: each loads far more text, and they disagree with each other and with the site.
