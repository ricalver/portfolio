# 0021. Use shadcn/ui and Tailwind CSS for components

- Status: proposed
- Date: 2026-12-19

## Context

The site's controls (buttons, menus, popovers, dialogs, form fields) are hand-written in React and one large stylesheet. Each new widget, such as the test run picker, means writing focus handling, keyboard support and ARIA by hand. The owner asked to use shadcn/ui wherever possible and to prefer popular libraries over homemade solutions.

## Decision

- **shadcn/ui (new-york style)** for UI parts. Components are copied into `apps/web/components/ui/` as the shadcn CLI does, built on Radix UI primitives, `cmdk` and `lucide-react` icons. `components.json` lets `pnpm dlx shadcn@latest add <name>` add more.
- **Tailwind CSS v4** through `@tailwindcss/postcss`, with `tw-animate-css` for the component animations. `app/styles.css` is the entry point.
- **No preflight.** Tailwind's reset is left out and `globals.css` is imported into the `base` layer, so existing pages look the same and utilities on components win over the site styles.
- **Site tokens stay the source of truth.** shadcn's color names (`primary`, `muted`, `border` and so on) map onto the site's `--signal`, `--ink`, `--rule` and other tokens in `@theme inline`, so components follow the light and dark palettes and the color pickers. `dark:` follows the system setting unless the header toggle chose a theme.
- `components/ui/` is vendored code: TypeDoc skips it, and it is changed only by re-adding a component or by small, commented edits.

## Consequences

- New runtime dependencies: `radix-ui`, `cmdk`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`. Build-time: `tailwindcss`, `@tailwindcss/postcss`, `tw-animate-css`.
- Hand-written components move to shadcn/ui one at a time; their old CSS is removed as they move.

## Alternatives considered

- Keep hand-written components: more code to maintain and test for accessibility.
- A packaged component library (MUI, Chakra): heavier, and harder to match the site's look than copied components on its own tokens.
